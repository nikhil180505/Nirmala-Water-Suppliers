const path = require('path');
process.env.DATABASE_URL = "postgresql://water_tanker:change-me-to-a-real-password@localhost:5432/water_tanker_db?schema=public";
const { PrismaClient } = require('../../backend/node_modules/@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('=== NWS Database Audit ===');
  
  // 1. Tankers
  const tankers = await prisma.tanker.findMany({
    include: {
      supplier: { include: { user: true } },
      capacity: true,
      waterType: true,
      orders: {
        where: { status: { in: ['ACCEPTED', 'DISPATCHED', 'ARRIVED', 'DELIVERING'] } }
      }
    }
  });
  console.log(`\nTotal Tankers: ${tankers.length}`);
  tankers.forEach(t => {
    console.log({
      id: t.id,
      reg: t.registrationNumber,
      status: t.status,
      cap: t.capacity?.label,
      waterType: t.waterType?.name,
      supplier: t.supplier?.businessName,
      supStatus: t.supplier?.verificationStatus,
      supAvail: t.supplier?.isAvailable,
      userStatus: t.supplier?.user?.status,
      busyOrders: t.orders.length
    });
  });

  // 2. Suppliers
  const suppliers = await prisma.supplierProfile.findMany({
    include: { user: true, tankers: true }
  });
  console.log(`\nTotal Suppliers: ${suppliers.length}`);
  suppliers.forEach(s => {
    console.log({
      id: s.id,
      businessName: s.businessName,
      status: s.verificationStatus,
      isAvailable: s.isAvailable,
      lat: s.latitude,
      lng: s.longitude,
      tankersCount: s.tankers.length,
      userEmail: s.user?.email,
      userStatus: s.user?.status
    });
  });

  // 3. Customers
  const customers = await prisma.customerProfile.findMany({
    include: { user: true, addresses: true, orders: true }
  });
  console.log(`\nTotal Customers: ${customers.length}`);
  customers.forEach(c => {
    console.log({
      id: c.id,
      name: c.name,
      email: c.user?.email,
      addressesCount: c.addresses.length,
      ordersCount: c.orders.length
    });
  });

  // 4. Pricing Rules
  const rules = await prisma.tankerPricingRule.findMany({
    include: { capacity: true, waterType: true }
  });
  console.log(`\nTotal Pricing Rules: ${rules.length}`);
  rules.forEach(r => {
    console.log({
      id: r.id,
      cap: r.capacity.label,
      water: r.waterType.name,
      price: Number(r.tankerPrice),
      delivery: Number(r.deliveryCharge),
      active: r.isActive
    });
  });

  // 5. Orders
  const orders = await prisma.order.findMany({
    include: { tanker: true, customer: true, supplier: true }
  });
  console.log(`\nTotal Orders: ${orders.length}`);
  orders.forEach(o => {
    console.log({
      id: o.id,
      num: o.orderNumber,
      status: o.status,
      total: Number(o.totalAmount),
      tankerReg: o.tanker?.registrationNumber,
      customer: o.customer?.name,
      supplier: o.supplier?.businessName
    });
  });

  await prisma.$disconnect();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
