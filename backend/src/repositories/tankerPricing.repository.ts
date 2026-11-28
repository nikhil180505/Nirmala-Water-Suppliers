import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

const ruleInclude = {
  capacity: true,
  waterType: true,
  history: { orderBy: { createdAt: "desc" }, take: 50 },
} satisfies Prisma.TankerPricingRuleInclude;

interface CachedPricingRule {
  rule: any;
  expiresAt: number;
}
const activePricingCache = new Map<string, CachedPricingRule>();
const PRICING_CACHE_TTL_MS = 30_000;

export function clearActivePricingCache() {
  activePricingCache.clear();
}

export function findAllPricingRules() {
  return prisma.tankerPricingRule.findMany({ include: ruleInclude, orderBy: [{ capacity: { liters: "asc" } }, { waterType: { displayOrder: "asc" } }] });
}

export function findPricingRuleById(id: string) {
  return prisma.tankerPricingRule.findUnique({ where: { id }, include: ruleInclude });
}

export async function findActivePricingRule(capacityId: string, waterTypeId: string) {
  const key = `${capacityId}:${waterTypeId}`;
  const now = Date.now();
  const cached = activePricingCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.rule;
  }
  const rule = await prisma.tankerPricingRule.findFirst({
    where: { capacityId, waterTypeId, isActive: true, capacity: { isActive: true }, waterType: { isActive: true } },
    include: { capacity: true, waterType: true },
  });
  activePricingCache.set(key, { rule, expiresAt: now + PRICING_CACHE_TTL_MS });
  return rule;
}

export function createPricingRule(data: {
  capacityId: string;
  waterTypeId: string;
  tankerPrice: number;
  deliveryCharge: number;
  changedByUserId: string;
}) {
  clearActivePricingCache();
  const { changedByUserId, ...rule } = data;
  return prisma.$transaction(async (tx) => {
    const created = await tx.tankerPricingRule.create({ data: rule });
    await tx.tanker.updateMany({
      where: { capacityId: created.capacityId, waterTypeId: created.waterTypeId },
      data: { price: created.tankerPrice },
    });
    await tx.tankerPricingRuleHistory.create({
      data: {
        pricingRuleId: created.id,
        changedByUserId,
        tankerPrice: created.tankerPrice,
        deliveryCharge: created.deliveryCharge,
        isActive: created.isActive,
      },
    });
    return tx.tankerPricingRule.findUniqueOrThrow({ where: { id: created.id }, include: ruleInclude });
  });
}

export function updatePricingRule(id: string, data: {
  tankerPrice?: number;
  deliveryCharge?: number;
  isActive?: boolean;
  changedByUserId: string;
}) {
  clearActivePricingCache();
  const { changedByUserId, ...changes } = data;
  return prisma.$transaction(async (tx) => {
    const current = await tx.tankerPricingRule.findUnique({ where: { id } });
    if (!current) return null;
    const updated = await tx.tankerPricingRule.update({ where: { id }, data: changes });
    await tx.tanker.updateMany({
      where: { capacityId: updated.capacityId, waterTypeId: updated.waterTypeId },
      data: { price: updated.tankerPrice },
    });
    await tx.tankerPricingRuleHistory.create({
      data: {
        pricingRuleId: id,
        changedByUserId,
        tankerPrice: updated.tankerPrice,
        deliveryCharge: updated.deliveryCharge,
        isActive: updated.isActive,
      },
    });
    return tx.tankerPricingRule.findUniqueOrThrow({ where: { id }, include: ruleInclude });
  });
}
