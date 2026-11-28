import bcrypt from "bcryptjs";

// 12 rounds is a reasonable balance of security vs. hashing latency for an
// MVP running on ordinary hardware. Revisit upward as hardware improves.
const SALT_ROUNDS = 12;

export function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, SALT_ROUNDS);
}

export function comparePassword(plainPassword: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}
