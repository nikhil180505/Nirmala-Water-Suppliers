import { prisma } from "../config/prisma";

export function findCustomerByUserId(userId: string) {
  return prisma.customerProfile.findUnique({ where: { userId } });
}

export function findCustomerById(id: string) {
  return prisma.customerProfile.findUnique({
    where: { id },
    include: { user: { select: { id: true, email: true, phone: true, status: true } } },
  });
}

export function setPremiumPaymentTermDays(id: string, premiumPaymentTermDays: number | null) {
  return prisma.customerProfile.update({
    where: { id },
    data: { premiumPaymentTermDays },
    include: { user: { select: { id: true, email: true, phone: true, status: true } } },
  });
}

export function countCustomers() {
  return prisma.customerProfile.count();
}

export async function listCustomers(params: { skip: number; take: number }) {
  const [items, totalCount] = await prisma.$transaction([
    prisma.customerProfile.findMany({
      skip: params.skip,
      take: params.take,
      orderBy: { createdAt: "desc" },
      include: { user: { select: { id: true, email: true, phone: true, status: true } } },
    }),
    prisma.customerProfile.count(),
  ]);
  return { items, totalCount };
}
