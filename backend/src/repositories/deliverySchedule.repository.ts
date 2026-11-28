import { Prisma, ScheduleFrequency, ScheduleStatus } from "@prisma/client";
import { prisma } from "../config/prisma";

const scheduleInclude = {
  address: true,
  capacity: true,
  waterType: true,
  occurrences: {
    orderBy: { scheduledFor: "desc" as const },
    take: 60,
    include: {
      request: {
        select: {
          id: true,
          requestNumber: true,
          status: true,
          createdAt: true,
        },
      },
    },
  },
} satisfies Prisma.DeliveryScheduleInclude;

export function createSchedule(data: {
  customerId: string;
  addressId: string;
  capacityId: string;
  waterTypeId: string;
  frequency: ScheduleFrequency;
  status?: ScheduleStatus;
  startDate: Date;
  endDate?: Date | null;
  deliveryTime: string;
  timeZone?: string;
  nextRunAt: Date;
}) {
  return prisma.deliverySchedule.create({
    data,
    include: scheduleInclude,
  });
}

export function findSchedulesByCustomer(customerId: string) {
  return prisma.deliverySchedule.findMany({
    where: { customerId },
    include: scheduleInclude,
    orderBy: [{ status: "asc" }, { nextRunAt: "asc" }],
  });
}

export function findScheduleById(id: string) {
  return prisma.deliverySchedule.findUnique({
    where: { id },
    include: scheduleInclude,
  });
}

export function updateSchedule(
  id: string,
  data: Partial<{
    status: ScheduleStatus;
    deliveryTime: string;
    nextRunAt: Date;
    lastRunAt: Date;
  }>
) {
  return prisma.deliverySchedule.update({
    where: { id },
    data,
    include: scheduleInclude,
  });
}

export function deleteSchedule(id: string) {
  return prisma.deliverySchedule.delete({
    where: { id },
  });
}

export function findDueSchedules(asOf: Date) {
  return prisma.deliverySchedule.findMany({
    where: {
      status: "ACTIVE",
      nextRunAt: { lte: asOf },
    },
    include: {
      customer: { select: { id: true, userId: true, name: true } },
      address: true,
      capacity: true,
      waterType: true,
    },
    orderBy: { nextRunAt: "asc" },
  });
}

export function findOccurrenceByIdempotency(idempotencyKey: string) {
  return prisma.scheduledOccurrence.findUnique({
    where: { idempotencyKey },
  });
}

export function recordOccurrence(data: {
  scheduleId: string;
  requestId?: string | null;
  scheduledFor: Date;
  status: string;
  idempotencyKey: string;
  failureReason?: string | null;
}) {
  return prisma.scheduledOccurrence.create({
    data,
  });
}
