import { Prisma, UserRole, UserStatus } from "@prisma/client";
import { prisma } from "../config/prisma";

const userWithProfiles = {
  customerProfile: true,
  supplierProfile: true,
} satisfies Prisma.UserInclude;

interface UserListFilter {
  role?: UserRole;
  status?: UserStatus;
  skip: number;
  take: number;
}

export async function listUsers(filter: UserListFilter) {
  const where: Prisma.UserWhereInput = {
    ...(filter.role ? { role: filter.role } : {}),
    ...(filter.status ? { status: filter.status } : {}),
  };

  const [items, totalCount] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      include: userWithProfiles,
      orderBy: { createdAt: "desc" },
      skip: filter.skip,
      take: filter.take,
    }),
    prisma.user.count({ where }),
  ]);

  return { items, totalCount };
}

export function findUserById(id: string) {
  return prisma.user.findUnique({ where: { id }, include: userWithProfiles });
}

export function updateUserStatus(id: string, status: UserStatus) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741210, hashtext(${id}))) AS user_lock`;
    return tx.user.update({ where: { id }, data: { status }, include: userWithProfiles });
  });
}
