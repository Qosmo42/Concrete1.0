import { randomBytes } from "node:crypto";

export function generateBookingId(): string {
  return `HB-${randomBytes(4).toString("hex").toUpperCase()}`;
}