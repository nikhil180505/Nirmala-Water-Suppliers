import { createSchedule, processDueSchedules, isValidCalendarDate, parseDeliveryDateTime, deliverToday } from "../../src/services/deliverySchedule.service";
import { prisma } from "../../src/config/prisma";
import { env } from "../../src/config/env";
import * as scheduleRepo from "../../src/repositories/deliverySchedule.repository";
import * as pricingService from "../../src/services/tankerPricing.service";
import { AppError } from "../../src/utils/AppError";

jest.mock("../../src/config/prisma", () => ({
  prisma: {
    customerProfile: { findUnique: jest.fn() },
    address: { findFirst: jest.fn() },
    tankerCapacity: { findFirst: jest.fn() },
    waterType: { findFirst: jest.fn() },
    scheduledOccurrence: { create: jest.fn(), findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn(), upsert: jest.fn() },
    tankerRequest: { create: jest.fn(), findFirst: jest.fn() },
    deliverySchedule: { update: jest.fn(), findUnique: jest.fn() },
    $transaction: jest.fn((cb) => cb(prisma)),
    $queryRaw: jest.fn().mockResolvedValue([{ locked: 1 }]),
    $executeRaw: jest.fn().mockResolvedValue(1),
  },
}));

jest.mock("../../src/repositories/deliverySchedule.repository", () => ({
  createSchedule: jest.fn(),
  findScheduleById: jest.fn(),
  findSchedulesByCustomer: jest.fn(),
  findDueSchedules: jest.fn(),
  updateSchedule: jest.fn(),
  deleteSchedule: jest.fn(),
  recordOccurrence: jest.fn(),
  findOccurrenceByIdempotency: jest.fn(),
}));

jest.mock("../../src/services/tankerPricing.service", () => ({
  getQuoteForPair: jest.fn(),
}));

describe("deliverySchedule.service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("scheduled delivery disabled behavior for launch", () => {
    it("rejects createSchedule when scheduled delivery processing is disabled", async () => {
      (env as any).ENABLE_SCHEDULED_DELIVERIES = false;
      await expect(
        createSchedule("user-1", {
          addressId: "addr-1",
          capacityId: "cap-1",
          waterTypeId: "wt-1",
          frequency: "DAILY",
          startDate: "2026-10-25",
          deliveryTime: "09:00",
        })
      ).rejects.toThrow("Scheduled delivery processing is currently disabled for launch. Please use on-demand booking.");
    });

    it("returns safe disabled response from processDueSchedules when feature is disabled", async () => {
      (env as any).ENABLE_SCHEDULED_DELIVERIES = false;
      const res = await processDueSchedules();
      expect(res).toEqual({
        processedCount: 0,
        dispatchedCount: 0,
        failedCount: 0,
        message: "Scheduled delivery processing is currently disabled for launch.",
      });
      expect(scheduleRepo.findDueSchedules).not.toHaveBeenCalled();
    });
  });

  describe("calendar date and IST time parsing validation", () => {
    beforeEach(() => {
      (env as any).ENABLE_SCHEDULED_DELIVERIES = true;
    });
    it("validates real calendar dates correctly with leap years", () => {
      expect(isValidCalendarDate(2026, 2, 28)).toBe(true);
      expect(isValidCalendarDate(2024, 2, 29)).toBe(true); // 2024 is a leap year
      expect(isValidCalendarDate(2026, 2, 29)).toBe(false); // 2026 is NOT a leap year
      expect(isValidCalendarDate(2026, 2, 31)).toBe(false); // February 31 is impossible
      expect(isValidCalendarDate(2026, 4, 30)).toBe(true);
      expect(isValidCalendarDate(2026, 4, 31)).toBe(false); // April has 30 days
      expect(isValidCalendarDate(2026, 11, 31)).toBe(false); // November has 30 days
      expect(isValidCalendarDate(2026, 12, 31)).toBe(true);
    });

    it("rejects impossible dates instead of allowing JavaScript to normalize them", () => {
      expect(() => parseDeliveryDateTime("2026-02-31", "10:00")).toThrow(
        "Invalid calendar date. The specified date does not exist in the calendar."
      );
      expect(() => parseDeliveryDateTime("2026-02-29", "10:00")).toThrow(
        "Invalid calendar date. The specified date does not exist in the calendar."
      );
      expect(() => parseDeliveryDateTime("2026-04-31", "10:00")).toThrow(
        "Invalid calendar date. The specified date does not exist in the calendar."
      );
    });

    it("rejects invalid time formats and out-of-range times", () => {
      expect(() => parseDeliveryDateTime("2026-05-10", "25:00")).toThrow("Invalid time format. Expected HH:MM.");
      expect(() => parseDeliveryDateTime("2026-05-10", "12:60")).toThrow("Invalid time format. Expected HH:MM.");
      expect(() => parseDeliveryDateTime("2026-05-10", "9:00")).toThrow("Invalid time format. Expected HH:MM.");
      expect(() => parseDeliveryDateTime("2026-05-10", "09:65")).toThrow("Invalid time format. Expected HH:MM.");
    });

    it("anchors delivery times strictly to Asia/Kolkata (UTC+05:30) regardless of local server timezone", () => {
      const parsed = parseDeliveryDateTime("2026-06-15", "09:00");
      // 09:00 IST is exactly 03:30 UTC
      expect(parsed.toISOString()).toBe("2026-06-15T03:30:00.000Z");
      expect(parsed.getUTCHours()).toBe(3);
      expect(parsed.getUTCMinutes()).toBe(30);
    });

    it("rejects invalid date format", async () => {
      (prisma.customerProfile.findUnique as jest.Mock).mockResolvedValue({ id: "cust-1" });
      (prisma.address.findFirst as jest.Mock).mockResolvedValue({ id: "addr-1" });
      (prisma.tankerCapacity.findFirst as jest.Mock).mockResolvedValue({ id: "cap-1", label: "5000 L" });
      (prisma.waterType.findFirst as jest.Mock).mockResolvedValue({ id: "wt-1", name: "Potable" });
      (pricingService.getQuoteForPair as jest.Mock).mockResolvedValue({
        tankerPrice: 1500,
        deliveryCharge: 200,
        pricingRuleId: "rule-1",
      });

      await expect(
        createSchedule("user-1", {
          addressId: "addr-1",
          capacityId: "cap-1",
          waterTypeId: "wt-1",
          frequency: "ONE_TIME",
          startDate: "invalid-date",
          deliveryTime: "10:00",
        })
      ).rejects.toThrow("Invalid date format. Expected YYYY-MM-DD.");
    });

    it("rejects one-time deliveries scheduled in the past", async () => {
      (prisma.customerProfile.findUnique as jest.Mock).mockResolvedValue({ id: "cust-1" });
      (prisma.address.findFirst as jest.Mock).mockResolvedValue({ id: "addr-1" });
      (prisma.tankerCapacity.findFirst as jest.Mock).mockResolvedValue({ id: "cap-1", label: "5000 L" });
      (prisma.waterType.findFirst as jest.Mock).mockResolvedValue({ id: "wt-1", name: "Potable" });
      (pricingService.getQuoteForPair as jest.Mock).mockResolvedValue({
        tankerPrice: 1500,
        deliveryCharge: 200,
        pricingRuleId: "rule-1",
      });

      await expect(
        createSchedule("user-1", {
          addressId: "addr-1",
          capacityId: "cap-1",
          waterTypeId: "wt-1",
          frequency: "ONE_TIME",
          startDate: "2020-01-01",
          deliveryTime: "10:00",
        })
      ).rejects.toThrow("One-time delivery must be scheduled for a future time.");
    });
  });

  describe("processDueSchedules - failure retry and atomic schedule advancement", () => {
    beforeEach(() => {
      (env as any).ENABLE_SCHEDULED_DELIVERIES = true;
    });

    const mockSchedule = {
      id: "sched-1",
      status: "ACTIVE",
      frequency: "DAILY",
      nextRunAt: new Date("2026-10-22T04:00:00.000Z"),
      customerId: "cust-1",
      addressId: "addr-1",
      capacityId: "cap-1",
      waterTypeId: "wt-1",
      customer: { id: "cust-1", userId: "user-1", name: "Test Cust" },
      address: {
        formattedAddress: "123 Main St",
        landmark: "Near Tower",
        latitude: 19.076,
        longitude: 72.8777,
        locationAccuracyMeters: 5,
        locationCapturedAt: new Date(),
      },
      capacity: { label: "5000 L" },
      waterType: { name: "Potable" },
    };

    it("records a temporary failure without advancing schedule nextRunAt", async () => {
      (scheduleRepo.findDueSchedules as jest.Mock).mockResolvedValue([mockSchedule]);
      (prisma.deliverySchedule.findUnique as jest.Mock).mockResolvedValue(mockSchedule);
      (prisma.scheduledOccurrence.findUnique as jest.Mock).mockResolvedValue(null);

      // Simulate a failure during pricing calculation
      (pricingService.getQuoteForPair as jest.Mock).mockRejectedValue(new Error("Pricing service timeout"));

      const now = new Date("2026-10-22T05:00:00.000Z");
      const result = await processDueSchedules(now);

      expect(result.results[0].status).toBe("FAILED");
      expect(result.results[0].error).toContain("Pricing service timeout");
      // Occurrence must be persisted via atomic raw SQL upsert
      expect(prisma.$executeRaw).toHaveBeenCalled();
      // Tanker request must NOT be created
      expect(prisma.tankerRequest.create).not.toHaveBeenCalled();
      // Schedule nextRunAt must NOT be advanced
      expect(prisma.deliverySchedule.update).not.toHaveBeenCalled();
    });

    it("safely retries a previously failed occurrence and atomically creates request and advances schedule", async () => {
      (scheduleRepo.findDueSchedules as jest.Mock).mockResolvedValue([mockSchedule]);
      (prisma.deliverySchedule.findUnique as jest.Mock).mockResolvedValue(mockSchedule);

      // Occurrence was previously recorded as FAILED
      const failedOccurrence = {
        id: "occ-failed-1",
        scheduleId: "sched-1",
        status: "FAILED",
        idempotencyKey: `sched_sched-1_${mockSchedule.nextRunAt.toISOString()}`,
      };
      (prisma.scheduledOccurrence.findUnique as jest.Mock).mockResolvedValue(failedOccurrence);

      (pricingService.getQuoteForPair as jest.Mock).mockResolvedValue({
        tankerPrice: 1500,
        deliveryCharge: 200,
        pricingRuleId: "rule-1",
      });
      (prisma.tankerRequest.create as jest.Mock).mockResolvedValue({ id: "req-new-123" });

      const now = new Date("2026-10-22T05:00:00.000Z");
      const result = await processDueSchedules(now);

      expect(result.results[0].status).toBe("DISPATCHED");
      expect(result.results[0].requestId).toBe("req-new-123");

      // Tanker request was created
      expect(prisma.tankerRequest.create).toHaveBeenCalled();

      // Occurrence was updated to DISPATCHED with requestId
      expect(prisma.scheduledOccurrence.update).toHaveBeenCalledWith({
        where: { id: "occ-failed-1" },
        data: {
          requestId: "req-new-123",
          status: "DISPATCHED",
          failureReason: null,
        },
      });

      // Schedule nextRunAt was advanced
      expect(prisma.deliverySchedule.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "sched-1" },
          data: expect.objectContaining({ nextRunAt: expect.any(Date), lastRunAt: now }),
        })
      );
    });

    it("safely skips schedule if already processed or advanced by overlapping worker", async () => {
      (scheduleRepo.findDueSchedules as jest.Mock).mockResolvedValue([mockSchedule]);

      // Simulate re-reading schedule inside transaction where nextRunAt has already advanced into future
      (prisma.deliverySchedule.findUnique as jest.Mock).mockResolvedValue({
        ...mockSchedule,
        nextRunAt: new Date("2026-10-23T04:00:00.000Z"), // Already advanced by competing worker!
      });

      const now = new Date("2026-10-22T05:00:00.000Z");
      const result = await processDueSchedules(now);

      // Tanker request should NOT be created
      expect(prisma.tankerRequest.create).not.toHaveBeenCalled();
      expect(result.results.length).toBe(0);
    });

    it("does not duplicate request if occurrence was already DISPATCHED", async () => {
      (scheduleRepo.findDueSchedules as jest.Mock).mockResolvedValue([mockSchedule]);
      (prisma.deliverySchedule.findUnique as jest.Mock).mockResolvedValue(mockSchedule);

      // Occurrence was already DISPATCHED
      (prisma.scheduledOccurrence.findUnique as jest.Mock).mockResolvedValue({
        id: "occ-done-1",
        scheduleId: "sched-1",
        status: "DISPATCHED",
        requestId: "existing-req-id",
        idempotencyKey: `sched_sched-1_${mockSchedule.nextRunAt.toISOString()}`,
      });

      const now = new Date("2026-10-22T05:00:00.000Z");
      const result = await processDueSchedules(now);

      expect(prisma.tankerRequest.create).not.toHaveBeenCalled();
      expect(result.results[0].status).toBe("DISPATCHED");
      expect(result.results[0].requestId).toBe("existing-req-id");
    });

    it("prevents a failed concurrent worker from overwriting an occurrence already dispatched by another worker", async () => {
      (scheduleRepo.findDueSchedules as jest.Mock).mockResolvedValue([mockSchedule]);

      let occurrenceState: {
        id: string;
        scheduleId: string;
        status: string;
        requestId: string | null;
        idempotencyKey: string;
        failureReason: string | null;
      } | null = null;

      let scheduleState = { ...mockSchedule };
      let createdRequestCount = 0;
      let workerInvocation = 0;

      (pricingService.getQuoteForPair as jest.Mock).mockResolvedValue({
        tankerPrice: 1500,
        deliveryCharge: 200,
        pricingRuleId: "rule-1",
      });

      (prisma.$transaction as jest.Mock).mockImplementation(async (callback) => {
        workerInvocation++;
        if (workerInvocation === 1) {
          // Worker 1 succeeds
          const txMock = {
            $queryRaw: jest.fn().mockResolvedValue([{ locked: 1 }]),
            deliverySchedule: {
              findUnique: jest.fn().mockResolvedValue(scheduleState),
              update: jest.fn().mockImplementation(({ data }) => {
                scheduleState = { ...scheduleState, ...data };
                return scheduleState;
              }),
            },
            scheduledOccurrence: {
              findUnique: jest.fn().mockImplementation(() => occurrenceState),
              create: jest.fn().mockImplementation(({ data }) => {
                occurrenceState = { id: "occ-dispatched-1", ...data, failureReason: null };
                return occurrenceState;
              }),
              update: jest.fn().mockImplementation(({ data }) => {
                occurrenceState = { ...occurrenceState!, ...data };
                return occurrenceState;
              }),
            },
            tankerRequest: {
              create: jest.fn().mockImplementation(() => {
                createdRequestCount++;
                return { id: `req-dispatched-${createdRequestCount}` };
              }),
            },
          };
          return callback(txMock);
        } else {
          // Worker 2 encounters an error
          throw new Error("Lock timeout: concurrent transaction aborted");
        }
      });

      (prisma.scheduledOccurrence.findUnique as jest.Mock).mockImplementation(() => occurrenceState);
      const updateOccurrenceSpy = jest.fn();
      (prisma.scheduledOccurrence.update as jest.Mock).mockImplementation(updateOccurrenceSpy);

      const now = new Date("2026-10-22T05:00:00.000Z");

      const [worker1Result, worker2Result] = await Promise.all([
        processDueSchedules(now),
        processDueSchedules(now),
      ]);

      expect(worker1Result.results[0].status).toBe("DISPATCHED");
      expect(worker1Result.results[0].requestId).toBe("req-dispatched-1");

      // Verify exactly ONE request was created
      expect(createdRequestCount).toBe(1);

      // Verify final occurrence remains DISPATCHED and was not overwritten to FAILED
      expect(occurrenceState).not.toBeNull();
      expect(occurrenceState!.status).toBe("DISPATCHED");
      expect(occurrenceState!.requestId).toBe("req-dispatched-1");

      expect(updateOccurrenceSpy).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "FAILED" }),
        })
      );
    });
  });

  describe("deliverToday", () => {
    const mockCustomer = { id: "cust-1", userId: "user-1" };
    const mockSchedule = {
      id: "sched-1",
      customerId: "cust-1",
      addressId: "addr-1",
      capacityId: "cap-1",
      waterTypeId: "wt-1",
      status: "ACTIVE",
      frequency: "WEEKLY",
      nextRunAt: new Date("2026-10-28T09:00:00.000Z"),
      deliveryTime: "09:00",
      address: {
        formattedAddress: "123 Water Street",
        landmark: "Near gate",
        latitude: 12.9716,
        longitude: 77.5946,
      },
    };

    it("creates a separate on-demand TankerRequest and leaves recurring nextRunAt intact", async () => {
      (prisma.customerProfile.findUnique as jest.Mock).mockResolvedValue(mockCustomer);
      (scheduleRepo.findScheduleById as jest.Mock).mockResolvedValue(mockSchedule);
      (prisma.tankerRequest.findFirst as jest.Mock).mockResolvedValue(null);
      (pricingService.getQuoteForPair as jest.Mock).mockResolvedValue({
        pricingRuleId: "rule-1",
        tankerPrice: 1500,
        deliveryCharge: 0,
        capacityLabel: "6,000 Liters",
        waterTypeName: "Potable Water",
      });

      const mockCreatedRequest = { id: "req-today-1", requestNumber: "TR-TODAY-1", status: "SEARCHING" };
      const mockCreatedOccurrence = { id: "occ-today-1", status: "DISPATCHED" };

      (prisma.$transaction as jest.Mock).mockImplementation(async (cb) => {
        const tx = {
          tankerRequest: { create: jest.fn().mockResolvedValue(mockCreatedRequest) },
          scheduledOccurrence: { create: jest.fn().mockResolvedValue(mockCreatedOccurrence) },
        };
        return cb(tx);
      });

      const result = await deliverToday("user-1", "sched-1");

      expect(result.request).toEqual(mockCreatedRequest);
      expect(result.schedule).toEqual(mockSchedule);
      // Confirmed recurring schedule.nextRunAt was not modified
      expect(mockSchedule.nextRunAt.toISOString()).toBe("2026-10-28T09:00:00.000Z");
    });

    it("rejects deliver-today if another searching request for this tanker/address is already active today", async () => {
      (prisma.customerProfile.findUnique as jest.Mock).mockResolvedValue(mockCustomer);
      (scheduleRepo.findScheduleById as jest.Mock).mockResolvedValue(mockSchedule);
      (prisma.tankerRequest.findFirst as jest.Mock).mockResolvedValue({ id: "active-req-1", status: "SEARCHING" });

      await expect(deliverToday("user-1", "sched-1")).rejects.toThrow(
        "A delivery request for this tanker and address is already actively searching."
      );
    });
  });
});
