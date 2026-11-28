// Deliberately thin: for MVP this just wraps console so every part of the
// app logs through one place. Swappable for pino/winston later without
// touching call sites.

/* eslint-disable no-console */
export const logger = {
  info: (...args: unknown[]) => console.log("[INFO]", ...args),
  warn: (...args: unknown[]) => console.warn("[WARN]", ...args),
  error: (...args: unknown[]) => console.error("[ERROR]", ...args),
};
