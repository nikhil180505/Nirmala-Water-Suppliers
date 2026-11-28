const baseURL = 'http://localhost:4000';

async function testBookingFlow() {
  console.log('--- Testing Booking Flow against http://localhost:4000 ---');
  
  // 1. Register or login a test customer
  const email = `test-cust-${Date.now()}@test.com`;
  const password = 'Password@123';
  
  console.log('Registering customer:', email);
  const regRes = await fetch(`${baseURL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      role: 'CUSTOMER',
      name: 'Test Customer'
    })
  });
  const regData = await regRes.json();
  console.log('Register result:', regRes.status, regData);
  if (!regData.success) return;

  const token = regData.data.accessToken;

  // 2. Create a delivery address for customer
  console.log('Creating delivery address...');
  const addrRes = await fetch(`${baseURL}/api/addresses`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      label: 'Home',
      formattedAddress: '123 MG Road, Indiranagar, Bengaluru',
      latitude: 12.9716,
      longitude: 77.5946,
      isDefault: true
    })
  });
  const addrData = await addrRes.json();
  console.log('Address result:', addrRes.status, addrData);
  if (!addrData.success) return;
  const addressId = addrData.data.id;

  // 3. Get active tankers
  console.log('Fetching active tankers...');
  const tankersRes = await fetch(`${baseURL}/api/tankers`);
  const tankersData = await tankersRes.json();
  const tanker = tankersData.data[0];
  console.log('Selected tanker:', tanker.id, tanker.capacity.label, tanker.price);

  // 4. Try pricing quote
  console.log('Testing pricing quote endpoint for tanker capacity & waterType...');
  const quoteRes = await fetch(`${baseURL}/api/tankers/pricing/quote?capacityId=${tanker.capacityId}&waterTypeId=${tanker.waterTypeId}`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const quoteData = await quoteRes.json();
  console.log('Pricing quote endpoint result:', quoteRes.status, quoteData);

  // 5. Try creating order
  console.log('Placing order with tankerId:', tanker.id, 'and addressId:', addressId);
  const orderRes = await fetch(`${baseURL}/api/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      tankerId: tanker.id,
      addressId: addressId,
      customerNote: 'Please call on arrival'
    })
  });
  const orderData = await orderRes.json();
  console.log('Order creation result:', orderRes.status, orderData);

  // 6. If created, fetch customer orders
  if (orderData.success) {
    console.log('Fetching customer orders list...');
    const myOrdersRes = await fetch(`${baseURL}/api/orders/mine`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const myOrdersData = await myOrdersRes.json();
    console.log('Customer orders:', myOrdersRes.status, myOrdersData.data?.length, 'orders');
  }
}

testBookingFlow().catch(console.error);
