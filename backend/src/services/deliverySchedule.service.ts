import { ScheduleFrequency } from "@prisma/client";
import { randomUUID } from "crypto";
import { AppError } from "../utils/AppError";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { logger } from "../utils/logger";
import * as scheduleRepo from "../repositories/deliverySchedule.repository";
import { lockAndAssertDeliveryCapacity, lockAndAssertPremiumCredit } from "../repositories/premiumFinance.repository";
import { getQuoteForPair } from "./tankerPricing.service";
import { generateTankerRequestNumber } from "../utils/tankerRequestNumber";
import { CreateScheduleInput, UpdateScheduleInput } from "../validators/schedule.validators";

async function reserveScheduledDeliveryCapacity(tx: Parameters<typeof lockAndAssertDeliveryCapacity>[0], capacityId: string, customerId: string, amount: number) {
  try {
    await lockAndAssertDeliveryCapacity(tx, capacityId, 1);
    await lockAndAssertPremiumCredit(tx, customerId, amount);
  } catch (error) {
    if (error instanceof Error && error.message === "DELIVERY_CAPACITY_EXHAUSTED") throw AppError.conflict("Our tankers are currently fully booked for the available delivery window. Please try again tomorrow.");
    if (error instanceof Error && error.message === "PREMIUM_BOOKINGS_SUSPENDED") throw AppError.forbidden("Premium bookings are temporarily paused for this account. Please contact Nirmala Water Supplier.");
    if (error instanceof Error && error.message === "PREMIUM_CREDIT_LIMIT_EXCEEDED") throw AppError.conflict("This booking exceeds your available premium credit. Please clear an outstanding balance or contact Nirmala Water Supplier.");
    throw error;
  }
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
  const daysInMonth = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month];
}

export function parseDeliveryDateTime(dateStr: string, timeStr: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw AppError.badRequest("Invalid date format. Expected YYYY-MM-DD.");
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr)) {
    throw AppError.badRequest("Invalid time format. Expected HH:MM.");
  }
  const [yearStr, monthStr, dayStr] = dateStr.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);
  if (isNaN(year) || isNaN(month) || isNaN(day) || !isValidCalendarDate(year, month, day)) {
    throw AppError.badRequest("Invalid calendar date. The specified date does not exist in the calendar.");
  }

  // Construct explicit ISO-8601 string pinned to Indian Standard Time (UTC+05:30)
  // regardless of the operating system or server timezone.
  const isoStr = `${dateStr}T${timeStr}:00+05:30`;
  const result = new Date(isoStr);
  if (isNaN(result.getTime())) {
    throw AppError.badRequest("Invalid delivery date provided.");
  }
  return result;
}

function calculateNextRun(current: Date, frequency: ScheduleFrequency): Date | null {
  switch (frequency) {
    case "ONE_TIME":
      return null;
    case "DAILY":
      return new Date(current.getTime() + 24 * 60 * 60 * 1000);
    case "EVERY_TWO_DAYS":
      return new Date(current.getTime() + 2 * 24 * 60 * 60 * 1000);
    case "WEEKLY":
      return new Date(current.getTime() + 7 * 24 * 60 * 60 * 1000);
    default:
      return null;
  }
}

export async function createSchedule(userId: string, input: CreateScheduleInput) {
  if (!env.ENABLE_SCHEDULED_DELIVERIES) {
    throw AppError.badRequest("Scheduled delivery processing is currently disabled for launch. Please use on-demand booking.");
  }

  const customer = await prisma.customerProfile.findUnique({ where: { userId } });
  if (!customer) throw AppError.forbidden("Only customers can schedule water deliveries.");

  const address = await prisma.address.findFirst({
    where: { id: input.addressId, customerId: customer.id },
  });
  if (!address) throw AppError.badRequest("Delivery address not found or not owned by customer.");

  // Verify capacity and water type exist and are active
  const [capacity, waterType] = await Promise.all([
    prisma.tankerCapacity.findFirst({ where: { id: input.capacityId, isActive: true } }),
    prisma.waterType.findFirst({ where: { id: input.waterTypeId, isActive: true } }),
  ]);
  if (!capacity || !waterType) {
    throw AppError.badRequest("Selected tanker capacity or water type is inactive.");
  }

  // Verify that an active pricing rule exists for this combination
  await getQuoteForPair(input.capacityId, input.waterTypeId);

  const startDateTime = parseDeliveryDateTime(input.startDate, input.deliveryTime);
  const now = new Date();

  let nextRunAt = startDateTime;
  if (startDateTime.getTime() <= now.getTime()) {
    if (input.frequency === "ONE_TIME") {
      throw AppError.badRequest("One-time delivery must be scheduled for a future time.");
    }
    // For recurring, advance until future
    let candidate = startDateTime;
    while (candidate.getTime() <= now.getTime()) {
      const next = calculateNextRun(candidate, input.frequency);
      if (!next) break;
      candidate = next;
    }
    nextRunAt = candidate;
  }

  const endDate = input.endDate ? parseDeliveryDateTime(input.endDate, "23:59") : null;
  if (endDate && endDate.getTime() < nextRunAt.getTime()) {
    throw AppError.badRequest("End date cannot be earlier than the first scheduled delivery.");
  }

  return scheduleRepo.createSchedule({
    customerId: customer.id,
    addressId: input.addressId,
    capacityId: input.capacityId,
    waterTypeId: input.waterTypeId,
    frequency: input.frequency,
    startDate: startDateTime,
    endDate,
    deliveryTime: input.deliveryTime,
    nextRunAt,
  });
}

export async function getCustomerSchedules(userId: string) {
  const customer = await prisma.customerProfile.findUnique({ where: { userId } });
  if (!customer) throw AppError.forbidden("Only customers have schedules.");
  return scheduleRepo.findSchedulesByCustomer(customer.id);
}

export async function updateSchedule(userId: string, scheduleId: string, input: UpdateScheduleInput) {
  const customer = await prisma.customerProfile.findUnique({ where: { userId } });
  if (!customer) throw AppError.forbidden("Only customers can manage schedules.");

  const schedule = await scheduleRepo.findScheduleById(scheduleId);
  if (!schedule || schedule.customerId !== customer.id) {
    throw AppError.notFound("Schedule not found.");
  }

  const data: Parameters<typeof scheduleRepo.updateSchedule>[1] = {};
  if (input.status) data.status = input.status;
  if (input.deliveryTime) data.deliveryTime = input.deliveryTime;

  return scheduleRepo.updateSchedule(scheduleId, data);
}

export async function skipNextOccurrence(userId: string, scheduleId: string) {
  const customer = await prisma.customerProfile.findUnique({ where: { userId } });
  if (!customer) throw AppError.forbidden("Only customers can skip deliveries.");

  const schedule = await scheduleRepo.findScheduleById(scheduleId);
  if (!schedule || schedule.customerId !== customer.id) {
    throw AppError.notFound("Schedule not found.");
  }

  if (schedule.status !== "ACTIVE") {
    throw AppError.badRequest("Can only skip active schedules.");
  }

  const scheduledFor = schedule.nextRunAt;
  const idempotencyKey = `sched_${schedule.id}_${scheduledFor.toISOString()}`;

  // Record skipped occurrence
  await scheduleRepo.recordOccurrence({
    scheduleId: schedule.id,
    scheduledFor,
    status: "SKIPPED",
    idempotencyKey,
    failureReason: "Skipped by customer",
  });

  const nextRun = calculateNextRun(scheduledFor, schedule.frequency);
  if (!nextRun || (schedule.endDate && nextRun.getTime() > schedule.endDate.getTime())) {
    return scheduleRepo.updateSchedule(scheduleId, { status: "COMPLETED" });
  }

  return scheduleRepo.updateSchedule(scheduleId, { nextRunAt: nextRun });
}

export async function cancelSchedule(userId: string, scheduleId: string) {
  const customer = await prisma.customerProfile.findUnique({ where: { userId } });
  if (!customer) throw AppError.forbidden("Only customers can cancel schedules.");

  const schedule = await scheduleRepo.findScheduleById(scheduleId);
  if (!schedule || schedule.customerId !== customer.id) {
    throw AppError.notFound("Schedule not found.");
  }

  return scheduleRepo.updateSchedule(scheduleId, { status: "CANCELLED" });
}

export async function deliverToday(userId: string, scheduleId: string) {
  const customer = await prisma.customerProfile.findUnique({ where: { userId } });
  if (!customer) throw AppError.forbidden("Only customers can request deliveries.");

  const schedule = await scheduleRepo.findScheduleById(scheduleId);
  if (!schedule || schedule.customerId !== customer.id) {
    throw AppError.notFound("Schedule not found.");
  }

  if (schedule.status !== "ACTIVE") {
    throw AppError.badRequest("Can only request immediate delivery for active schedules.");
  }

  // Prevent duplicate or conflicting orders for today:
  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);

  // Check if an occurrence has already been created/dispatched for this schedule today
  const existingTodayOccurrence = await prisma.scheduledOccurrence.findFirst({
    where: {
      scheduleId: schedule.id,
      scheduledFor: {
        gte: todayStart,
        lte: todayEnd,
      },
      status: { in: ["DISPATCHED", "PENDING"] },
    },
  });

  if (existingTodayOccurrence) {
    throw AppError.conflict("A delivery has already been scheduled or dispatched for today.");
  }

  // Also check if there is an active SEARCHING TankerRequest from this schedule for today
  const existingSearchingRequest = await prisma.tankerRequest.findFirst({
    where: {
      customerId: customer.id,
      addressId: schedule.addressId,
      capacityId: schedule.capacityId,
      waterTypeId: schedule.waterTypeId,
      status: "SEARCHING",
      createdAt: {
        gte: todayStart,
      },
    },
  });

  if (existingSearchingRequest) {
    throw AppError.conflict("A delivery request for this tanker and address is already actively searching.");
  }

  const quote = await getQuoteForPair(schedule.capacityId, schedule.waterTypeId);
  const requestNumber = generateTankerRequestNumber();
  const idempotencyKey = `sched_${schedule.id}_today_${now.toISOString().slice(0, 10)}`;

  // Create one-time TankerRequest that leaves the recurring schedule unchanged
  const result = await prisma.$transaction(async (tx) => {
    await reserveScheduledDeliveryCapacity(tx, schedule.capacityId, customer.id, quote.totalAmount);
    const request = await tx.tankerRequest.create({
      data: {
        requestNumber,
        customerId: customer.id,
        addressId: schedule.addressId,
        deliveryAddressSnapshot: schedule.address.formattedAddress,
        deliveryLandmarkSnapshot: schedule.address.landmark,
        deliveryLatitudeSnapshot: Number(schedule.address.latitude),
        deliveryLongitudeSnapshot: Number(schedule.address.longitude),
        deliveryLocationAccuracyMetersSnapshot: schedule.address.locationAccuracyMeters == null ? undefined : Number(schedule.address.locationAccuracyMeters),
        deliveryLocationCapturedAtSnapshot: schedule.address.locationCapturedAt ?? undefined,
        capacityId: schedule.capacityId,
        waterTypeId: schedule.waterTypeId,
        status: "SEARCHING",
        tankerPriceSnapshot: quote.tankerPrice,
        deliveryChargeSnapshot: quote.deliveryCharge,
        pricingRuleIdSnapshot: quote.pricingRuleId,
        pricingCapacityLabelSnapshot: quote.capacityLabel,
        pricingWaterTypeNameSnapshot: quote.waterTypeName,
        paymentMethod: "COD",
        premiumPaymentTermDaysSnapshot: customer.premiumPaymentTermDays ?? undefined,
        expiresAt: new Date("9999-12-31T23:59:59.999Z"),
      },
    });

    const occurrence = await tx.scheduledOccurrence.create({
      data: {
        scheduleId: schedule.id,
        requestId: request.id,
        scheduledFor: now,
        status: "DISPATCHED",
        idempotencyKey,
      },
    });

    // Note: schedule nextRunAt remains unchanged!
    return { request, occurrence };
  });

  const updatedSchedule = await scheduleRepo.findScheduleById(schedule.id);
  return { schedule: updatedSchedule, request: result.request };
}

export async function deleteSchedule(userId: string, scheduleId: string) {
  const customer = await prisma.customerProfile.findUnique({ where: { userId } });
  if (!customer) throw AppError.forbidden("Only customers can delete schedules.");

  const schedule = await scheduleRepo.findScheduleById(scheduleId);
  if (!schedule || schedule.customerId !== customer.id) {
    throw AppError.notFound("Schedule not found.");
  }

  return scheduleRepo.deleteSchedule(scheduleId);
}

/**
 * Idempotent occurrence processor that enters due scheduled deliveries
 * into the standard request queue.
 *
 * Safe for repeated and overlapping runs:
 * - Uses transactional row/advisory locking (pg_advisory_xact_lock on schedule ID)
 * - Uses deterministic idempotencyKey
 * - Employs atomic creation of TankerRequest + ScheduledOccurrence + nextRunAt advancement
 * - Fetches fresh dynamic pricing at dispatch time
 * - Does NOT reserve tankers in advance
 */
export async function processDueSchedules(now = new Date()) {
  if (!env.ENABLE_SCHEDULED_DELIVERIES) {
    logger.info("Scheduled delivery processing is currently disabled for launch.");
    return {
      processedCount: 0,
      dispatchedCount: 0,
      failedCount: 0,
      message: "Scheduled delivery processing is currently disabled for launch.",
    };
  }

  const dueSchedules = await scheduleRepo.findDueSchedules(now);
  const results: Array<{ scheduleId: string; status: string; requestId?: string; error?: string }> = [];

  for (const schedule of dueSchedules) {
    try {
      const outcome = await prisma.$transaction(async (tx) => {
        // Serialise processing for this specific schedule across overlapping worker runs
        await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(741211, hashtext(${schedule.id}))) AS sched_proc_lock`;

        // 1. Re-read the latest schedule state within the locked transaction
        const currentSchedule = await tx.deliverySchedule.findUnique({
          where: { id: schedule.id },
          include: {
          customer: { select: { id: true, userId: true, name: true, premiumPaymentTermDays: true } },
            address: true,
            capacity: true,
            waterType: true,
          },
        });

        // If inactive or nextRunAt has already advanced beyond now, another worker already processed it.
        if (!currentSchedule || currentSchedule.status !== "ACTIVE" || currentSchedule.nextRunAt.getTime() > now.getTime()) {
          return null;
        }

        const scheduledFor = currentSchedule.nextRunAt;
        const idempotencyKey = `sched_${currentSchedule.id}_${scheduledFor.toISOString()}`;

        // 2. Check if occurrence was already recorded
        const existingOccurrence = await tx.scheduledOccurrence.findUnique({
          where: { idempotencyKey },
        });

        // If occurrence has already succeeded or was skipped by customer, ensure schedule is advanced and exit safely
        if (existingOccurrence && (existingOccurrence.status === "DISPATCHED" || existingOccurrence.status === "SKIPPED")) {
          const nextRun = calculateNextRun(scheduledFor, currentSchedule.frequency);
          if (!nextRun || (currentSchedule.endDate && nextRun.getTime() > currentSchedule.endDate.getTime())) {
            await tx.deliverySchedule.update({
              where: { id: currentSchedule.id },
              data: { status: "COMPLETED", lastRunAt: now },
            });
          } else {
            await tx.deliverySchedule.update({
              where: { id: currentSchedule.id },
              data: { nextRunAt: nextRun, lastRunAt: now },
            });
          }
          return { scheduleId: currentSchedule.id, status: existingOccurrence.status, requestId: existingOccurrence.requestId || undefined };
        }

        // Note: If existingOccurrence has status === "FAILED", we allow safe retry now.

        // 3. Fetch dynamic pricing
        const quote = await getQuoteForPair(currentSchedule.capacityId, currentSchedule.waterTypeId);

        await reserveScheduledDeliveryCapacity(tx, currentSchedule.capacityId, currentSchedule.customerId, quote.totalAmount);

        // 4. Create standard TankerRequest atomically
        const requestNumber = generateTankerRequestNumber();
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15-minute acceptance window

        const request = await tx.tankerRequest.create({
          data: {
            requestNumber,
            customer: { connect: { id: currentSchedule.customerId } },
            address: { connect: { id: currentSchedule.addressId } },
            deliveryAddressSnapshot: currentSchedule.address.formattedAddress,
            deliveryLandmarkSnapshot: currentSchedule.address.landmark,
            deliveryLatitudeSnapshot: currentSchedule.address.latitude,
            deliveryLongitudeSnapshot: currentSchedule.address.longitude,
            deliveryLocationAccuracyMetersSnapshot: currentSchedule.address.locationAccuracyMeters,
            deliveryLocationCapturedAtSnapshot: currentSchedule.address.locationCapturedAt,
            capacity: { connect: { id: currentSchedule.capacityId } },
            waterType: { connect: { id: currentSchedule.waterTypeId } },
            status: "SEARCHING",
            tankerPriceSnapshot: quote.tankerPrice,
            deliveryChargeSnapshot: quote.deliveryCharge,
            pricingRuleIdSnapshot: quote.pricingRuleId,
            pricingCapacityLabelSnapshot: currentSchedule.capacity.label,
            pricingWaterTypeNameSnapshot: currentSchedule.waterType.name,
            paymentMethod: "COD",
            premiumPaymentTermDaysSnapshot: currentSchedule.customer.premiumPaymentTermDays ?? undefined,
            expiresAt,
          },
        });

        // 5. Record or update occurrence link atomically
        if (existingOccurrence) {
          await tx.scheduledOccurrence.update({
            where: { id: existingOccurrence.id },
            data: {
              requestId: request.id,
              status: "DISPATCHED",
              failureReason: null,
            },
          });
        } else {
          await tx.scheduledOccurrence.create({
            data: {
              scheduleId: currentSchedule.id,
              requestId: request.id,
              scheduledFor,
              status: "DISPATCHED",
              idempotencyKey,
            },
          });
        }

        // 6. Advance schedule to next occurrence or mark completed
        const nextRun = calculateNextRun(scheduledFor, currentSchedule.frequency);
        if (!nextRun || (currentSchedule.endDate && nextRun.getTime() > currentSchedule.endDate.getTime())) {
          await tx.deliverySchedule.update({
            where: { id: currentSchedule.id },
            data: { status: "COMPLETED", lastRunAt: now },
          });
        } else {
          await tx.deliverySchedule.update({
            where: { id: currentSchedule.id },
            data: { nextRunAt: nextRun, lastRunAt: now },
          });
        }

        return { scheduleId: currentSchedule.id, status: "DISPATCHED", requestId: request.id };
      }, { maxWait: 5000, timeout: 15000 });

      if (outcome) {
        results.push(outcome);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to dispatch scheduled delivery.";
      try {
        const scheduledFor = schedule.nextRunAt;
        const idempotencyKey = `sched_${schedule.id}_${scheduledFor.toISOString()}`;

        // Atomic PostgreSQL statement: only insert FAILED if row doesn't exist,
        // and only update to FAILED if the existing row is still eligible (NOT already DISPATCHED or SKIPPED).
        await prisma.$executeRaw`
          INSERT INTO scheduled_occurrences ("id", "scheduleId", "scheduledFor", "status", "idempotencyKey", "failureReason", "createdAt")
          VALUES (${randomUUID()}, ${schedule.id}, ${scheduledFor}, 'FAILED', ${idempotencyKey}, ${message}, NOW())
          ON CONFLICT ("idempotencyKey")
          DO UPDATE SET
            "status" = 'FAILED',
            "failureReason" = EXCLUDED."failureReason"
          WHERE scheduled_occurrences.status NOT IN ('DISPATCHED', 'SKIPPED');
        `;
      } catch {
        // Occurrence might already be recorded or another transaction handled it
      }
      results.push({ scheduleId: schedule.id, status: "FAILED", error: message });
    }
  }

  return { processed: results.length, results };
}
