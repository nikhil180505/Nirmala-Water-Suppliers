import { Prisma, SupplierVerificationStatus } from "@prisma/client";
import { prisma } from "../config/prisma";

export function findSupplierByUserId(userId: string) {
  return prisma.supplierProfile.findUnique({ where: { userId } });
}

export function findSupplierById(id: string) {
  return prisma.supplierProfile.findUnique({
    where: { id },
    include: { user: { select: { email: true, phone: true, status: true } } },
  });
}

export function setSupplierAvailability(userId: string, isAvailable: boolean) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741206, hashtext(${userId}))) AS supplier_lock`;
    const supplier = await tx.supplierProfile.findUnique({ where: { userId }, select: { id: true, isAvailable: true, verificationStatus: true } });
    if (!supplier) return null;
    if (isAvailable && supplier.verificationStatus !== "APPROVED") throw new Error("SUPPLIER_NOT_APPROVED");
    return tx.supplierProfile.update({ where: { id: supplier.id }, data: { isAvailable } });
  }, { maxWait: 5000, timeout: 15000 });
}

export function updateSupplierProfile(id: string, data: { businessName: string; latitude?: number; longitude?: number }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741206, hashtext(${id}))) AS supplier_lock`;
    return tx.supplierProfile.update({ where: { id }, data });
  });
}

export function updateSupplierVerification(
  id: string,
  verificationStatus: SupplierVerificationStatus,
  verificationNotes?: string
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741206, hashtext(${id}))) AS supplier_lock`;
    const changed = await tx.supplierProfile.updateMany({
      where: { id, verificationStatus: { not: verificationStatus } },
      data: { verificationStatus, verificationNotes },
    });
    if (changed.count !== 1) return null;
    const supplier = await tx.supplierProfile.findUnique({ where: { id }, select: { id: true, userId: true, businessName: true } });
    if (!supplier) return null;
    await tx.notification.create({
      data: {
        userId: supplier.userId,
        title: verificationStatus === "APPROVED" ? "Supplier account approved" : "Supplier account reviewed",
        message: verificationStatus === "APPROVED"
          ? "Your supplier account has been approved. You can now manage tankers and receive requests."
          : `Your supplier account was not approved. ${verificationNotes ?? "Review the supplier dashboard for next steps."}`,
        type: "SUPPLIER_APPROVAL",
      },
    });
    return supplier;
  }, { maxWait: 5000, timeout: 15000 });
}

interface SupplierListFilter {
  verificationStatus?: SupplierVerificationStatus;
  skip: number;
  take: number;
}

export async function listSuppliers(filter: SupplierListFilter) {
  const where: Prisma.SupplierProfileWhereInput = filter.verificationStatus
    ? { verificationStatus: filter.verificationStatus }
    : {};

  const [items, totalCount] = await prisma.$transaction([
    prisma.supplierProfile.findMany({
      where,
      skip: filter.skip,
      take: filter.take,
      orderBy: { createdAt: "desc" },
      include: { user: { select: { email: true, phone: true, status: true } } },
    }),
    prisma.supplierProfile.count({ where }),
  ]);

  return { items, totalCount };
}

export function countSuppliers() {
  return prisma.supplierProfile.count();
}

export function countSuppliersByStatus(status: SupplierVerificationStatus) {
  return prisma.supplierProfile.count({ where: { verificationStatus: status } });
}
