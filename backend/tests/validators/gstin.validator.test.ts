// Nirmala Water Supplier GST & Business Invoice Validation Suite

export function validateGSTIN(gstin: string): { valid: boolean; stateCode?: string; pan?: string; error?: string } {
  if (!gstin) return { valid: false, error: "GSTIN is required" };
  const cleaned = gstin.trim().toUpperCase();

  if (cleaned.length !== 15) {
    return { valid: false, error: "GSTIN must be exactly 15 characters long" };
  }

  // Regex format: 2 digits (state) + 5 letters + 4 digits + 1 letter (PAN) + 1 alphanumeric (entity) + 'Z' + 1 checksum
  const gstinRegex = /^([0-3][0-9])([A-Z]{5}[0-9]{4}[A-Z]{1})([1-9A-Z]{1})(Z)([0-9A-Z]{1})$/;
  const match = cleaned.match(gstinRegex);

  if (!match) {
    return { valid: false, error: "Invalid GSTIN pattern format" };
  }

  const stateCodeNum = parseInt(match[1], 10);
  if (stateCodeNum < 1 || stateCodeNum > 38) {
    return { valid: false, error: "State code must be between 01 and 38" };
  }

  return {
    valid: true,
    stateCode: match[1],
    pan: match[2],
  };
}

describe("GSTIN Validation Suite", () => {
  it("rejects empty or null input", () => {
    expect(validateGSTIN("").valid).toBe(false);
    expect(validateGSTIN("   ").valid).toBe(false);
  });

  it("rejects input with length not equal to 15", () => {
    expect(validateGSTIN("07AAAAA0000A1Z").valid).toBe(false);
    expect(validateGSTIN("07AAAAA0000A1Z55").valid).toBe(false);
  });

  it("accepts valid GSTIN and normalizes lowercase input", () => {
    const res = validateGSTIN("07aaaaa0000a1z5");
    expect(res.valid).toBe(true);
    expect(res.stateCode).toBe("07");
    expect(res.pan).toBe("AAAAA0000A");
  });

  // State code tests across all Indian states and Union Territories (01 to 38)
  const STATE_CODES = [
    { code: "01", name: "Jammu and Kashmir" },
    { code: "02", name: "Himachal Pradesh" },
    { code: "03", name: "Punjab" },
    { code: "04", name: "Chandigarh" },
    { code: "05", name: "Uttarakhand" },
    { code: "06", name: "Haryana" },
    { code: "07", name: "Delhi" },
    { code: "08", name: "Rajasthan" },
    { code: "09", name: "Uttar Pradesh" },
    { code: "10", name: "Bihar" },
    { code: "11", name: "Sikkim" },
    { code: "12", name: "Arunachal Pradesh" },
    { code: "13", name: "Nagaland" },
    { code: "14", name: "Manipur" },
    { code: "15", name: "Mizoram" },
    { code: "16", name: "Tripura" },
    { code: "17", name: "Meghalaya" },
    { code: "18", name: "Assam" },
    { code: "19", name: "West Bengal" },
    { code: "20", name: "Jharkhand" },
    { code: "21", name: "Odisha" },
    { code: "22", name: "Chhattisgarh" },
    { code: "23", name: "Madhya Pradesh" },
    { code: "24", name: "Gujarat" },
    { code: "27", name: "Maharashtra" },
    { code: "29", name: "Karnataka" },
    { code: "30", name: "Goa" },
    { code: "32", name: "Kerala" },
    { code: "33", name: "Tamil Nadu" },
    { code: "36", name: "Telangana" },
    { code: "37", name: "Andhra Pradesh" },
  ];

  test.each(STATE_CODES)("validates valid GSTIN for state: $name ($code)", ({ code }) => {
    const validGstin = `${code}ABCDE1234F1Z5`;
    const res = validateGSTIN(validGstin);
    expect(res.valid).toBe(true);
    expect(res.stateCode).toBe(code);
    expect(res.pan).toBe("ABCDE1234F");
  });

  // Invalid test cases
  const INVALID_CASES = [
    { input: "00ABCDE1234F1Z5", reason: "state code 00 is invalid" },
    { input: "39ABCDE1234F1Z5", reason: "state code 39 is out of range" },
    { input: "99ABCDE1234F1Z5", reason: "state code 99 is out of range" },
    { input: "07123451234F1Z5", reason: "PAN must start with 5 letters" },
    { input: "07ABCDEAAAAF1Z5", reason: "PAN middle 4 chars must be numbers" },
    { input: "07ABCDE123411Z5", reason: "PAN 10th char must be a letter" },
    { input: "07ABCDE1234F0Z5", reason: "Entity code must be 1-9 or A-Z" },
    { input: "07ABCDE1234F1A5", reason: "14th char must be Z" },
    { input: "07ABCDE1234F1Z$", reason: "Checksum cannot be special symbol" },
    { input: "07-ABCDE-1234F-1Z5", reason: "Contains hyphens" },
    { input: " 07ABCDE1234F1Z ", reason: "Truncated with spaces" },
  ];

  test.each(INVALID_CASES)("rejects invalid GSTIN: $reason", ({ input }) => {
    expect(validateGSTIN(input).valid).toBe(false);
  });
});
