import { AppError } from "../utils/AppError";
import { prisma } from "../config/prisma";
import * as pricingRepo from "../repositories/tankerPricing.repository";

type PriceInput = { tankerPrice: number; deliveryCharge?: number };
type UpdateInput = Partial<PriceInput> & { isActive?: boolean };

function validateMoney(value: number, label: string, allowZero: boolean) {
  if (!Number.isFinite(value) || (allowZero ? value < 0 : value <= 0) || Math.abs(value * 100 - Math.round(value * 100)) > 1e-8) {
    throw AppError.badRequest(`${label} must be ${allowZero ? "zero or greater" : "greater than zero"} with at most two decimal places.`);
  }
}

export function listPricingRules() {
  return pricingRepo.findAllPricingRules();
}

export async function createPricingRule(changedByUserId: string, input: PriceInput & { capacityId: string; waterTypeId: string }) {
  validateMoney(input.tankerPrice, "Tanker price", false);
  const deliveryCharge = input.deliveryCharge ?? 0;
  validateMoney(deliveryCharge, "Delivery charge", true);

  const [capacity, waterType, existing] = await Promise.all([
    prisma.tankerCapacity.findFirst({ where: { id: input.capacityId, isActive: true }, select: { id: true } }),
    prisma.waterType.findFirst({ where: { id: input.waterTypeId, isActive: true }, select: { id: true } }),
    prisma.tankerPricingRule.findUnique({ where: { capacityId_waterTypeId: { capacityId: input.capacityId, waterTypeId: input.waterTypeId } }, select: { id: true } }),
  ]);
  if (!capacity || !waterType) throw AppError.badRequest("Pricing requires an active capacity and water type.");
  if (existing) throw AppError.conflict("A pricing rule already exists for this capacity and water type. Update it instead.");

  try {
    return await pricingRepo.createPricingRule({
      capacityId: input.capacityId,
      waterTypeId: input.waterTypeId,
      tankerPrice: input.tankerPrice,
      deliveryCharge,
      changedByUserId,
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      throw AppError.conflict("A pricing rule already exists for this capacity and water type.");
    }
    throw error;
  }
}

export async function updatePricingRule(changedByUserId: string, id: string, input: UpdateInput) {
  if (input.tankerPrice !== undefined) validateMoney(input.tankerPrice, "Tanker price", false);
  if (input.deliveryCharge !== undefined) validateMoney(input.deliveryCharge, "Delivery charge", true);
  if (input.isActive === true) {
    const current = await pricingRepo.findPricingRuleById(id);
    if (!current) throw AppError.notFound("Pricing rule not found.");
    if (!current.capacity.isActive || !current.waterType.isActive) {
      throw AppError.badRequest("Activate the capacity and water type before activating this pricing rule.");
    }
  }
  const updated = await pricingRepo.updatePricingRule(id, { ...input, changedByUserId });
  if (!updated) throw AppError.notFound("Pricing rule not found.");
  return updated;
}

export async function getQuoteForPair(capacityId: string, waterTypeId: string) {
  const rule = await pricingRepo.findActivePricingRule(capacityId, waterTypeId);
  if (!rule) {
    throw AppError.conflict("No active pricing is configured for this tanker option.");
  }
  return {
    pricingRuleId: rule.id,
    capacityId: rule.capacityId,
    capacityLabel: rule.capacity.label,
    waterTypeId: rule.waterTypeId,
    waterTypeName: rule.waterType.name,
    tankerPrice: Number(rule.tankerPrice),
    deliveryCharge: Number(rule.deliveryCharge),
    totalAmount: Number(rule.tankerPrice) + Number(rule.deliveryCharge),
  };
}
