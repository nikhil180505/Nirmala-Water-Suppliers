import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { randomUUID, randomInt } from 'node:crypto';

const apiURL = 'http://localhost:4101';
const password = 'NwsTempApproval!2026';
const bcrypt = require('../../backend/node_modules/bcryptjs');

type AdminFixture = { id: string; phone: string; email: string; token: string };
let admin: AdminFixture;
const supplierUserIds: string[] = [];
const supplierProfileIds: string[] = [];
const tankerIds: string[] = [];

function sql(input: string) {
  return execSync('docker exec -i water-tanker-standalone-postgres-1 psql -v ON_ERROR_STOP=1 -U water_tanker -d water_tanker_db', {
    input,
    encoding: 'utf8',
  });
}

function assertLocalTarget() {
  const configured = process.env.E2E_BASE_URL || 'http://localhost:3000';
  const host = new URL(configured).hostname;
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(`Temporary admin tests are local-only; refusing target ${host}.`);
  }
}

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Phone Number or Legacy Email').fill(admin.phone);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /log in/i }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/admin');
}

async function adminToken(request: APIRequestContext) {
  const response = await request.post(`${apiURL}/api/auth/login`, {
    data: { identifier: admin.phone, password },
  });
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  return body.data.accessToken as string;
}

async function registerSupplier(request: APIRequestContext, label: string) {
  const unique = randomUUID().replaceAll('-', '').slice(0, 10);
  const phone = `+919${randomInt(100000000, 999999999)}`;
  const email = `approval.${unique}@example.test`;
  const businessName = `NWS Approval ${label} ${unique}`;
  const response = await request.post(`${apiURL}/api/auth/register`, {
    data: { name: businessName, businessName, phone, email, password: 'SupplierTest!2026', role: 'SUPPLIER' },
  });
  expect(response.status()).toBe(201);
  const body = await response.json();
  const userId = body.data.user.id as string;
  supplierUserIds.push(userId);
  const profileResponse = await request.get(`${apiURL}/api/suppliers/me`, {
    headers: { Authorization: `Bearer ${body.data.accessToken}` },
  });
  expect(profileResponse.ok()).toBeTruthy();
  const profile = (await profileResponse.json()).data;
  supplierProfileIds.push(profile.id);
  return { userId, profileId: profile.id as string, businessName, supplierToken: body.data.accessToken as string };
}

async function openCard(page: Page, uniqueText: string) {
  const text = page.getByText(uniqueText, { exact: true }).first();
  await expect(text).toBeVisible({ timeout: 20_000 });
  return text.locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
}

test.describe.serial('Admin supplier and tanker approval with a temporary admin', () => {
  test.beforeAll(async () => {
    assertLocalTarget();
    const id = randomUUID();
    const digits = `${Date.now()}${randomInt(100, 999)}`.slice(-9);
    const phone = `+919${digits}`;
    const email = `temp.admin.${id.slice(0, 8)}@example.test`;
    const hash = bcrypt.hashSync(password, 10);
    sql(`INSERT INTO users ("id", "phone", "email", "passwordHash", "role", "status", "createdAt", "updatedAt") VALUES ('${id}', '${phone}', '${email}', '${hash}', 'ADMIN', 'ACTIVE', NOW(), NOW());`);
    admin = { id, phone, email, token: '' };
  });

  test.afterAll(async () => {
    if (!admin?.id) return;
    const supplierIds = supplierProfileIds.map((id) => `'${id}'`).join(',') || "''";
    const userIds = [...supplierUserIds, admin.id].map((id) => `'${id}'`).join(',');
    const tankers = tankerIds.map((id) => `'${id}'`).join(',') || "''";
    sql(`
      BEGIN;
      ALTER TABLE tanker_approval_history DISABLE TRIGGER tanker_approval_history_append_only;
      DELETE FROM tanker_approval_history WHERE "actorUserId" = '${admin.id}' OR "tankerId" IN (${tankers});
      ALTER TABLE tanker_approval_history ENABLE TRIGGER tanker_approval_history_append_only;
      DELETE FROM notifications WHERE "userId" IN (${userIds});
      DELETE FROM tankers WHERE id IN (${tankers});
      DELETE FROM supplier_profiles WHERE id IN (${supplierIds});
      DELETE FROM users WHERE id IN (${userIds});
      COMMIT;
    `);
  });

  test('temporary admin can sign in and open supplier and tanker review queues', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/admin/suppliers');
    await expect(page.getByRole('heading', { name: /Supplier Operations & Verification/i })).toBeVisible();
    await page.goto('/admin/tankers');
    await expect(page.getByRole('heading', { name: /Tanker/i }).first()).toBeVisible();
  });

  test('admin approves a pending supplier and the decision is reflected in the queue and API', async ({ page, request }) => {
    admin.token = await adminToken(request);
    const supplier = await registerSupplier(request, 'Approve');
    await loginAsAdmin(page);
    await page.goto('/admin/suppliers');
    const card = await openCard(page, supplier.businessName);
    await expect(card.getByText('PENDING', { exact: true })).toBeVisible();
    await card.getByRole('button', { name: 'Approve Supplier', exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve Supplier', exact: true }).click();
    await expect(page.getByText(supplier.businessName, { exact: true })).toHaveCount(0);

    const result = await request.get(`${apiURL}/api/suppliers?status=APPROVED`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(result.ok()).toBeTruthy();
    const body = await result.json();
    expect(body.data.find((item: { id: string }) => item.id === supplier.profileId)?.verificationStatus).toBe('APPROVED');
  });

  test('admin rejects a pending supplier with a reason and the rejected queue retains that reason', async ({ page, request }) => {
    admin.token = await adminToken(request);
    const supplier = await registerSupplier(request, 'Reject');
    await loginAsAdmin(page);
    await page.goto('/admin/suppliers');
    const card = await openCard(page, supplier.businessName);
    await card.getByRole('button', { name: 'Reject', exact: true }).click();
    await card.getByPlaceholder('Reason for rejection (required)...').fill('Test rejection: missing verification document.');
    await card.getByRole('button', { name: 'Confirm Rejection', exact: true }).click();
    await expect(page.getByText(supplier.businessName, { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Rejected', exact: true }).click();
    const rejectedCard = await openCard(page, supplier.businessName);
    await expect(rejectedCard.getByText('REJECTED', { exact: true })).toBeVisible();
    await expect(rejectedCard.getByText(/missing verification document/i)).toBeVisible();

    const result = await request.get(`${apiURL}/api/suppliers?status=REJECTED`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(result.ok()).toBeTruthy();
    const body = await result.json();
    const record = body.data.find((item: { id: string }) => item.id === supplier.profileId);
    expect(record?.verificationStatus).toBe('REJECTED');
    expect(record?.verificationNotes).toMatch(/missing verification document/i);
  });

  test('admin approves a supplier tanker and the review history records the temporary admin', async ({ page, request }) => {
    admin.token = await adminToken(request);
    const supplier = await registerSupplier(request, 'Tanker');
    const supplierApproval = await request.post(`${apiURL}/api/suppliers/${supplier.profileId}/approve`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(supplierApproval.ok()).toBeTruthy();

    const [capacityResponse, waterTypeResponse] = await Promise.all([
      request.get(`${apiURL}/api/tankers/capacities?supplierOptions=true`),
      request.get(`${apiURL}/api/tankers/water-types?supplierOptions=true`),
    ]);
    const capacityId = (await capacityResponse.json()).data[0].id;
    const waterTypeId = (await waterTypeResponse.json()).data[0].id;
    const registrationNumber = `NWS${randomUUID().replaceAll('-', '').slice(0, 9).toUpperCase()}`;
    const createResponse = await request.post(`${apiURL}/api/tankers`, {
      headers: { Authorization: `Bearer ${supplier.supplierToken}` },
      data: { registrationNumber, capacityId, waterTypeId, description: 'Temporary admin approval browser fixture' },
    });
    expect(createResponse.status()).toBe(201);
    const tankerId = (await createResponse.json()).data.id as string;
    tankerIds.push(tankerId);

    await loginAsAdmin(page);
    await page.goto('/admin/tankers');
    const card = await openCard(page, registrationNumber);
    await card.getByRole('button', { name: 'Approve Tanker', exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve Tanker', exact: true }).click();
    await expect(page.getByText('Tanker Approved', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Active Marketplace', exact: true }).click();
    const activeCard = await openCard(page, registrationNumber);
    await expect(activeCard.getByText('Active', { exact: true })).toBeVisible();
    await activeCard.getByRole('button', { name: 'View review history', exact: true }).click();
    await expect(activeCard.getByText(new RegExp(admin.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))).toBeVisible();

    const historyResponse = await request.get(`${apiURL}/api/tankers/${tankerId}/approval-history`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(historyResponse.ok()).toBeTruthy();
    const history = (await historyResponse.json()).data;
    expect(history.some((entry: { action: string; actor?: { id: string } }) => entry.action === 'APPROVED' && entry.actor?.id === admin.id)).toBeTruthy();
  });
});
