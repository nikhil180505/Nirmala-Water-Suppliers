import { normalizePhoneNumber } from "../../src/utils/phone";

describe("normalizePhoneNumber", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["098765 43210", "+919876543210"],
    ["+91 (98765) 43210", "+919876543210"],
    ["0091 98765 43210", "+919876543210"],
    ["+14155552671", "+14155552671"],
  ])("normalizes %s to %s", (input, expected) => {
    expect(normalizePhoneNumber(input)).toBe(expected);
  });

  it.each(["", "123", "+91 12345 67890", "999999999999999999"])("rejects invalid phone %s", (input) => {
    expect(normalizePhoneNumber(input)).toBeNull();
  });
});
