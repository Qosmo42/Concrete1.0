/**
 * Demo-mode token estimate. Live Groq turns use the provider usage fields instead.
 * The estimate counts word-like runs and punctuation, which tracks prompt size
 * closely enough to compare a stuffed context with a trimmed one.
 */
export function estimateTokens(text: string): number {
  if (!text.trim()) return 0;
  const parts = text.match(/[A-Za-z0-9]+(?:'[A-Za-z]+)?|[^\sA-Za-z0-9]/g);
  return parts?.length ?? 0;
}

export function estimateMessagesTokens(parts: string[]): number {
  return parts.reduce((sum, part) => sum + estimateTokens(part), 0);
}
