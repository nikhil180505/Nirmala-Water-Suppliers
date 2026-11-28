"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizePhoneNumber = normalizePhoneNumber;
/** Normalize phone input to E.164. Unprefixed ten-digit Indian numbers default to +91. */
function normalizePhoneNumber(value) {
    let digits = value.trim().replace(/[\s().-]/g, "");
    if (digits.startsWith("00"))
        digits = `+${digits.slice(2)}`;
    if (!digits.startsWith("+") && digits.startsWith("0") && digits.length === 11)
        digits = digits.slice(1);
    if (!digits.startsWith("+") && /^[6-9]\d{9}$/.test(digits))
        digits = `+91${digits}`;
    else if (!digits.startsWith("+") && /^91[6-9]\d{9}$/.test(digits))
        digits = `+${digits}`;
    if (!/^\+[1-9]\d{7,14}$/.test(digits))
        return null;
    if (digits.startsWith("+91") && !/^\+91[6-9]\d{9}$/.test(digits))
        return null;
    return digits;
}
