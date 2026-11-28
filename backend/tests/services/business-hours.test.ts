import { isServiceOpen, SERVICE_CLOSE_HOUR, SERVICE_OPEN_HOUR, SERVICE_TIME_ZONE } from "../../src/config/business";

describe("service operating hours", () => {
  it("uses the documented Asia/Kolkata daily window by default", () => {
    expect(SERVICE_TIME_ZONE).toBe("Asia/Kolkata");
    expect(SERVICE_OPEN_HOUR).toBe(6);
    expect(SERVICE_CLOSE_HOUR).toBe(22);
    expect(isServiceOpen(new Date("2026-10-14T00:29:00.000Z"))).toBe(false);
    expect(isServiceOpen(new Date("2026-10-14T00:30:00.000Z"))).toBe(true);
    expect(isServiceOpen(new Date("2026-10-14T16:29:00.000Z"))).toBe(true);
    expect(isServiceOpen(new Date("2026-10-14T16:30:00.000Z"))).toBe(false);
  });
});
