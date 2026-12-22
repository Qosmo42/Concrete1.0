import "server-only";
import { hasLocale } from "@/lib/dictionaries";

const DEFAULT_PLACEHOLDER_ENCRYPTION_KEY = "12345678901234567890123456789012";

export interface EnvValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validates runtime environment variables without mutating process.env.
 * Treats placeholder or missing production secrets as errors in production
 * and warnings in development/test environments.
 */
export function validateEnv(
  env: Record<string, string | undefined> = process.env
): EnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const isProd = env.NODE_ENV === "production";

  const appUrl = env.NEXT_PUBLIC_APP_URL?.trim();
  if (!appUrl) {
    const msg = "NEXT_PUBLIC_APP_URL is not configured.";
    if (isProd) errors.push(msg);
    else warnings.push(msg);
  } else if (!isValidHttpUrl(appUrl)) {
    errors.push("NEXT_PUBLIC_APP_URL must be a valid http:// or https:// URL.");
  }

  const apiBaseUrl = env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (apiBaseUrl && !isValidHttpUrl(apiBaseUrl)) {
    errors.push(
      "NEXT_PUBLIC_API_BASE_URL must be a valid http:// or https:// URL."
    );
  }

  const apiTimeout = env.NEXT_PUBLIC_API_TIMEOUT?.trim();
  if (apiTimeout) {
    const parsed = Number(apiTimeout);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      errors.push(
        "NEXT_PUBLIC_API_TIMEOUT must be a positive integer (milliseconds)."
      );
    }
  }

  const defaultLocale = env.NEXT_PUBLIC_DEFAULT_LOCALE?.trim();
  if (defaultLocale && !hasLocale(defaultLocale)) {
    errors.push(
      `NEXT_PUBLIC_DEFAULT_LOCALE "${defaultLocale}" is not a supported locale.`
    );
  }

  const encryptionKey = env.ENCRYPTION_KEY ?? "";
  if (!encryptionKey) {
    const msg = "ENCRYPTION_KEY is missing.";
    if (isProd) errors.push(msg);
    else warnings.push(msg);
  } else {
    const byteLength = Buffer.byteLength(encryptionKey, "utf8");
    if (byteLength !== 32) {
      const msg = `ENCRYPTION_KEY must be exactly 32 UTF-8 bytes (received ${byteLength}).`;
      if (isProd) errors.push(msg);
      else warnings.push(msg);
    } else if (encryptionKey === DEFAULT_PLACEHOLDER_ENCRYPTION_KEY) {
      const msg = "ENCRYPTION_KEY is using the default placeholder value.";
      if (isProd) errors.push(msg);
      else warnings.push(msg);
    }
  }

  const sqidsAlphabet = env.SQIDS_ALPHABET?.trim();
  if (sqidsAlphabet) {
    const uniqueChars = new Set(sqidsAlphabet).size;
    if (uniqueChars < 3) {
      errors.push("SQIDS_ALPHABET must contain at least 3 unique characters.");
    }
  } else if (isProd) {
    warnings.push(
      "SQIDS_ALPHABET is not set; falling back to the default Sqids alphabet."
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Logs environment warnings and throws an Error if validation fails.
 */
export function assertValidEnv(
  env: Record<string, string | undefined> = process.env
): EnvValidationResult {
  const result = validateEnv(env);

  for (const warning of result.warnings) {
    console.warn(`[Env Warning]: ${warning}`);
  }

  if (!result.valid) {
    throw new Error(
      `Invalid environment configuration:\n- ${result.errors.join("\n- ")}`
    );
  }

  return result;
}
