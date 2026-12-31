/**
 * Scrubs secret-looking tokens, bearer headers, query-param credentials, and any
 * known runtime secret values before surfacing upstream error text to the UI,
 * logs, or OpenAI Live voice context.
 */
export function sanitizeErrorMessage(
  input: string,
  knownSecrets: Array<string | undefined | null> = [],
): string {
  let out = input || "Unexpected error";

  for (const secret of knownSecrets) {
    const trimmed = secret?.trim();
    if (trimmed && trimmed.length >= 6) {
      out = out.split(trimmed).join("[REDACTED]");
    }
  }

  // Redact Bearer tokens
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED]");
  // Redact token/password query parameters
  out = out.replace(/([?&](?:token|password|api_key|key)=)[^&\s"']+/gi, "$1[REDACTED]");
  // Redact common API key prefixes (OpenAI, Orgo, Anthropic, ephemeral keys)
  out = out.replace(/\b(?:sk|ek)[-_][A-Za-z0-9_-]{12,}\b/g, "[REDACTED]");

  return out.length > 500 ? `${out.slice(0, 499)}…` : out;
}
