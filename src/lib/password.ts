
import "server-only";

import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;

export async function hashPassword(
  password: string
): Promise<string> {
  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Password is too long");
  }

  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  passwordHash: string
): Promise<boolean> {
  if (Buffer.byteLength(password, "utf8") > 72) {
    return false;
  }

  return bcrypt.compare(password, passwordHash);
}
