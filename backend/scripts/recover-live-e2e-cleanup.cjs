const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const reportRoot = path.resolve(__dirname, '../../e2e-playwright/test-results');

function findReports(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return findReports(fullPath);
    return entry.name === 'workflow-summary.json' ? [fullPath] : [];
  });
}

(async () => {
  const reports = findReports(reportRoot)
    .map((file) => ({ file, data: JSON.parse(fs.readFileSync(file, 'utf8')) }))
    .filter(({ data }) => data.baseURL === 'https://web-five-amber-51.vercel.app' && data.tankerId && data.orderId)
    .sort((a, b) => Date.parse(b.data.createdAt) - Date.parse(a.data.createdAt));
  const report = reports[0];
  if (!report) throw new Error('No completed live workflow report with order/tanker identifiers was found.');
  const order = await prisma.order.findUnique({
    where: { id: report.data.orderId },
    select: {
      tankerId: true,
      customer: { select: { user: { select: { email: true } } } },
      supplier: { select: { user: { select: { email: true } } } },
    },
  });
  if (!order || order.tankerId !== report.data.tankerId) throw new Error('Live workflow order/tanker pair does not match the report.');
  const customerMatch = /^e2e\.customer\.([a-z0-9]{8,20})@example\.com$/.exec(order.customer.user.email || '');
  const supplierMatch = /^e2e\.supplier\.([a-z0-9]{8,20})@example\.com$/.exec(order.supplier.user.email || '');
  if (!customerMatch || customerMatch[1] !== supplierMatch?.[1]) throw new Error('Order participants are not the matching synthetic run accounts.');
  const runId = customerMatch[1];

  const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } });
  if (adminCount !== 2) throw new Error(`Expected exactly one original admin plus this run's temporary admin; found ${adminCount}.`);
  const createdAfter = new Date(Date.parse(report.data.createdAt) - 10 * 60 * 1000);
  const recentAdmins = await prisma.user.findMany({
    where: { role: 'ADMIN', email: null, phone: { startsWith: '+919' }, createdAt: { gte: createdAfter } },
    select: { id: true, phone: true },
  });
  if (recentAdmins.length !== 1) throw new Error(`Expected exactly one recent temporary admin; found ${recentAdmins.length}.`);
  const admin = recentAdmins[0];
  const [approvalActions, pricingChanges] = await Promise.all([
    prisma.tankerApprovalHistory.count({ where: { actorUserId: admin.id } }),
    prisma.tankerPricingRuleHistory.count({ where: { changedByUserId: admin.id } }),
  ]);
  if (approvalActions || pricingChanges) throw new Error('Recent admin has immutable history; refusing cleanup.');

  const child = spawnSync(process.execPath, [path.resolve(__dirname, 'cleanup-e2e-run.mjs')], {
    cwd: __dirname,
    stdio: 'inherit',
    env: {
      ...process.env,
      E2E_RUN_ID: runId,
      E2E_CLEANUP_CONFIRM: `CLEANUP-${runId}`,
      E2E_TEMP_ADMIN_PHONE: admin.phone,
      E2E_TEMP_ADMIN_CLEANUP_CONFIRM: `CLEANUP-ADMIN-${runId}`,
    },
  });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error(`Scoped E2E cleanup exited ${child.status}.`);

  const [remainingRunAccounts, remainingAdmin, remainingOrder, remainingTanker] = await Promise.all([
    prisma.user.count({ where: { email: { in: [`e2e.customer.${runId}@example.com`, `e2e.supplier.${runId}@example.com`] } } }),
    prisma.user.count({ where: { id: admin.id } }),
    prisma.order.count({ where: { id: report.data.orderId } }),
    prisma.tanker.count({ where: { id: report.data.tankerId } }),
  ]);
  if (remainingRunAccounts || remainingAdmin || remainingOrder || remainingTanker) throw new Error('Post-cleanup verification found remaining run records.');
  console.log(JSON.stringify({ run_id: runId, customer_supplier_accounts_remaining: 0, temporary_admin_remaining: 0, order_remaining: 0, tanker_remaining: 0 }));
})().catch((e) => { console.error('SCOPED_RECOVERY_FAILED', e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
