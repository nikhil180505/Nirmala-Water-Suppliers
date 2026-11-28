const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const API_URL = 'http://localhost:4101';
const envFile = fs.readFileSync('e2e-playwright/.env', 'utf8');
const getEnvVal = (k) => {
  const m = envFile.match(new RegExp(`${k}=(.*)`));
  return m ? m[1].trim() : null;
};

async function run() {
  const adminLogin = await (await fetch(API_URL + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'tempadmin@e2e.test', password: getEnvVal('E2E_ADMIN_PASSWORD') })
  })).json();

  const custLogin = await (await fetch(API_URL + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: '+919881506881', password: getEnvVal('E2E_CUSTOMER_PASSWORD') })
  })).json();

  const suppLogin = await (await fetch(API_URL + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: '+919881506882', password: getEnvVal('E2E_SUPPLIER_PASSWORD') })
  })).json();

  const tankerId = '07437970-3878-4d8e-aa36-49c7d898315c';
  const addrs = (await (await fetch(API_URL + '/api/addresses', {
    headers: { Authorization: `Bearer ${custLogin.data.accessToken}` }
  })).json()).data;
  const addr = addrs[0];

  // Set supplier location to match customer delivery area
  const setLoc = await (await fetch(`${API_URL}/api/suppliers/me`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${suppLogin.data.accessToken}` },
    body: JSON.stringify({
      businessName: 'Apex Water Logistics',
      latitude: Number(addr.latitude),
      longitude: Number(addr.longitude)
    })
  })).json();
  console.log('Supplier location updated:', setLoc.success);

  // Set premium 7 days
  const targetCust = (await (await fetch(`${API_URL}/api/admin/customers?limit=100`, {
    headers: { Authorization: `Bearer ${adminLogin.data.accessToken}` }
  })).json()).data.find(c => c.user?.phone === '+919881506881');

  await fetch(`${API_URL}/api/admin/customers/${targetCust.id}/premium`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.data.accessToken}` },
    body: JSON.stringify({ paymentTermDays: 7 })
  });

  const orderRes = await (await fetch(API_URL + '/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custLogin.data.accessToken}` },
    body: JSON.stringify({ tankerId, addressId: addrs[0].id })
  })).json();
  console.log('Created order:', orderRes.success, 'ID:', orderRes.data?.id, 'Term:', orderRes.data?.premiumPaymentTermDaysSnapshot);

  const orderId = orderRes.data.id;

  const acceptRes = await (await fetch(`${API_URL}/api/orders/${orderId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  })).json();
  console.log('Accept res:', acceptRes);

  const dispatchRes = await (await fetch(`${API_URL}/api/orders/${orderId}/dispatch`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  })).json();
  console.log('Dispatch res:', dispatchRes);

  const arrivedRes = await (await fetch(`${API_URL}/api/orders/${orderId}/arrived`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  })).json();
  console.log('Arrived res:', arrivedRes);

  // Early payment attempt (Supplier marks payment received before delivery completion)
  const earlyPayRes = await (await fetch(`${API_URL}/api/orders/${orderId}/payment/received`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  })).json();
  console.log('Early payment attempt (Expect Conflict):', earlyPayRes);

  // Complete order via admin
  const completeRes = await (await fetch(`${API_URL}/api/admin/orders/${orderId}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.data.accessToken}` },
    body: JSON.stringify({ confirmedDelivery: true, reason: 'Testing delivery complete' })
  })).json();
  console.log('Admin complete res:', completeRes);

  // Inspect order as customer
  const custView = await (await fetch(`${API_URL}/api/orders/${orderId}`, {
    headers: { Authorization: `Bearer ${custLogin.data.accessToken}` }
  })).json();
  console.log('Customer view after complete:', {
    status: custView.data?.status,
    paymentDueAt: custView.data?.paymentDueAt,
    premiumPaymentTermDaysSnapshot: custView.data?.premiumPaymentTermDaysSnapshot,
    paymentStatus: custView.data?.payment?.status
  });

  // Supplier marks payment received AFTER delivery completion
  const afterCompPayRes = await (await fetch(`${API_URL}/api/orders/${orderId}/payment/received`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  })).json();
  console.log('Payment after delivery completion:', afterCompPayRes);

  // 9. Now test 30-day term
  const set30 = await (await fetch(`${API_URL}/api/admin/customers/${targetCust.id}/premium`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.data.accessToken}` },
    body: JSON.stringify({ paymentTermDays: 30 })
  })).json();
  console.log('Set 30-day term:', set30.success, 'Term:', set30.data?.premiumPaymentTermDays);

  const order30Res = await (await fetch(API_URL + '/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custLogin.data.accessToken}` },
    body: JSON.stringify({ tankerId, addressId: addr.id })
  })).json();
  console.log('Order with 30-day term created:', order30Res.success, 'Snapshot:', order30Res.data?.premiumPaymentTermDaysSnapshot);

  // Clean up order30
  execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
    input: `
      DELETE FROM payments WHERE "orderId" = '${order30Res.data.id}';
      DELETE FROM order_status_history WHERE "orderId" = '${order30Res.data.id}';
      DELETE FROM orders WHERE id = '${order30Res.data.id}';
    `,
    encoding: 'utf8'
  });

  // 10. Remove premium status
  const removeRes = await (await fetch(`${API_URL}/api/admin/customers/${targetCust.id}/premium`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.data.accessToken}` },
    body: JSON.stringify({ paymentTermDays: null })
  })).json();
  console.log('Remove premium status:', removeRes.success, 'Term:', removeRes.data?.premiumPaymentTermDays);

  // 11. Standard customer order flow (payment confirmation allowed at ARRIVED)
  const stdOrderRes = await (await fetch(API_URL + '/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custLogin.data.accessToken}` },
    body: JSON.stringify({ tankerId, addressId: addr.id })
  })).json();
  console.log('Standard Order Created:', stdOrderRes.success, 'Snapshot:', stdOrderRes.data?.premiumPaymentTermDaysSnapshot);
  const stdOrderId = stdOrderRes.data.id;

  await fetch(`${API_URL}/api/orders/${stdOrderId}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  });
  await fetch(`${API_URL}/api/orders/${stdOrderId}/dispatch`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  });
  await fetch(`${API_URL}/api/orders/${stdOrderId}/arrived`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  });

  const stdArrivePay = await (await fetch(`${API_URL}/api/orders/${stdOrderId}/payment/received`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${suppLogin.data.accessToken}` }
  })).json();
  console.log('Standard customer payment at ARRIVED (Allowed):', stdArrivePay.success, 'Payment Status:', stdArrivePay.data?.payment?.status);

  // Complete standard order
  await fetch(`${API_URL}/api/admin/orders/${stdOrderId}/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.data.accessToken}` },
    body: JSON.stringify({ confirmedDelivery: true, reason: 'Complete standard order' })
  });

  // Cleanup standard order
  execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
    input: `
      DELETE FROM payments WHERE "orderId" = '${stdOrderId}';
      DELETE FROM order_status_history WHERE "orderId" = '${stdOrderId}';
      DELETE FROM orders WHERE id = '${stdOrderId}';
    `,
    encoding: 'utf8'
  });
  console.log('Standard order cleaned up:', stdOrderId);

  // Cleanup test order
  execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db`, {
    input: `
      DELETE FROM payments WHERE "orderId" = '${orderId}';
      DELETE FROM order_status_history WHERE "orderId" = '${orderId}';
      DELETE FROM orders WHERE id = '${orderId}';
    `,
    encoding: 'utf8'
  });
  console.log('Cleaned up order:', orderId);

  const usersCount = execSync(`docker exec -i water-tanker-standalone-postgres-1 psql -U water_tanker -d water_tanker_db -t -c "SELECT count(*) FROM users;"`, { encoding: 'utf8' }).trim();
  console.log('Database users count:', usersCount);
}

run().catch(console.error);
