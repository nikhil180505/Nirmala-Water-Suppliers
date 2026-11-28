// Removes only synthetic accounts and dependent rows created by one explicitly
// identified E2E run. Requires an exact confirmation token to prevent broad use.
const runId = process.env.E2E_RUN_ID;
const expectedConfirmation = `CLEANUP-${runId}`;
if (!runId || !/^[a-z0-9]{6,20}$/.test(runId) || process.env.E2E_CLEANUP_CONFIRM !== expectedConfirmation) {
  console.error("Refusing cleanup: set a valid E2E_RUN_ID and E2E_CLEANUP_CONFIRM=CLEANUP-<run-id>.");
  process.exit(2);
}

const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient();
const suffix = `-${runId}@e2e.test`;
const tempAdminPhone = process.env.E2E_TEMP_ADMIN_PHONE;
if (tempAdminPhone && process.env.E2E_TEMP_ADMIN_CLEANUP_CONFIRM !== `CLEANUP-ADMIN-${runId}`) {
  console.error("Refusing temporary-admin cleanup: confirmation token does not match this run.");
  process.exit(2);
}

try {
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { email: { endsWith: suffix } },
        { email: { in: [`e2e.customer.${runId}@example.com`, `e2e.supplier.${runId}@example.com`] } },
      ],
    },
    select: { id: true },
  });
  const userIds = users.map((user) => user.id);
  const tempAdmin = tempAdminPhone ? await prisma.user.findFirst({
    where: { phone: tempAdminPhone, email: null, role: "ADMIN" },
    select: { id: true },
  }) : null;
  if (userIds.length === 0 && !tempAdmin) {
    console.log("No synthetic accounts matched this run; nothing was removed.");
    process.exit(0);
  }

  if (tempAdmin) {
    const [approvalActions, pricingChanges] = await Promise.all([
      prisma.tankerApprovalHistory.count({ where: { actorUserId: tempAdmin.id } }),
      prisma.tankerPricingRuleHistory.count({ where: { changedByUserId: tempAdmin.id } }),
    ]);
    if (approvalActions || pricingChanges) {
      throw new Error("Temporary admin has immutable audit history; refusing to delete it.");
    }
  }

  const [customers, suppliers] = await Promise.all([
    prisma.customerProfile.findMany({ where: { userId: { in: userIds } }, select: { id: true } }),
    prisma.supplierProfile.findMany({ where: { userId: { in: userIds } }, select: { id: true } }),
  ]);
  const customerIds = customers.map((profile) => profile.id);
  const supplierIds = suppliers.map((profile) => profile.id);

  await prisma.$transaction(async (tx) => {
    if (customerIds.length || supplierIds.length) {
      await tx.order.deleteMany({
        where: {
          OR: [
            ...(customerIds.length ? [{ customerId: { in: customerIds } }] : []),
            ...(supplierIds.length ? [{ supplierId: { in: supplierIds } }] : []),
          ],
        },
      });
    }
    if (customerIds.length) {
      await tx.tankerRequest.deleteMany({ where: { customerId: { in: customerIds } } });
      await tx.address.deleteMany({ where: { customerId: { in: customerIds } } });
      await tx.customerProfile.deleteMany({ where: { id: { in: customerIds } } });
    }
    if (supplierIds.length) {
      await tx.tanker.deleteMany({ where: { supplierId: { in: supplierIds } } });
      await tx.supplierProfile.deleteMany({ where: { id: { in: supplierIds } } });
    }
    await tx.user.deleteMany({ where: { id: { in: userIds } } });
    if (tempAdmin) {
      await tx.user.deleteMany({ where: { id: tempAdmin.id, phone: tempAdminPhone, role: "ADMIN", email: null } });
    }
  });

  console.log(`Removed ${userIds.length} synthetic E2E account(s) and ${tempAdmin ? 1 : 0} temporary admin account for run ${runId}.`);
} finally {
  await prisma.$disconnect();
}
