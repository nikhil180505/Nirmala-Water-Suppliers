const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const phone = process.env.BOOTSTRAP_ADMIN_PHONE;
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const runId = process.env.E2E_RUN_ID;
if (!process.env.DATABASE_URL || !phone || !password || !/^[a-z0-9]{8,20}$/.test(runId || '') || process.env.E2E_TEMP_ADMIN_CONFIRM !== `CREATE-ADMIN-${runId}`) {
  console.error('Refusing temporary-admin creation: production DB, run ID, phone, password, or confirmation is missing.');
  process.exit(2);
}
if (!/^\+919\d{9}$/.test(phone) || password.length < 12 || password.length > 72) {
  console.error('Refusing temporary-admin creation: invalid test phone or password length.');
  process.exit(2);
}

const prisma = new PrismaClient();
(async () => {
  const existing = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (existing) throw new Error('Generated temporary-admin phone already exists.');
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.create({ data: { email: null, phone, passwordHash, role: 'ADMIN' }, select: { id: true } });
  console.log('Temporary production admin created for this E2E run.');
})().catch((e) => { console.error('TEMP_ADMIN_CREATE_FAILED', e.code || e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
