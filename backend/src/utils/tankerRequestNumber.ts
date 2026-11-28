import { randomBytes } from "crypto";

export function generateTankerRequestNumber(): string {
  return `REQ-${randomBytes(4).toString("hex").toUpperCase()}`;
}
