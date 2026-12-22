import { z } from 'zod';

const ProviderKind = z.enum(['anthropic', 'openai', 'ollama']);

const ProviderConfigSchema = z.object({
  id: z.string().min(1),
  kind: ProviderKind,
  baseUrl: z.string().url().optional(),
  /** Name of the environment variable holding the API key, e.g. "ANTHROPIC_API_KEY". */
  apiKeyEnv: z.string().optional(),
  /** Extra headers merged into every request to this provider (e.g. org IDs). */
  headers: z.record(z.string()).optional(),
  /** Per-provider request timeout in milliseconds. */
  timeoutMs: z.number().int().positive().default(60_000)
});

const RouteConfigSchema = z.object({
  /**
   * Match on the model name the caller asked for. Supports exact strings
   * and "*" as a trailing wildcard, e.g. "claude-*" or "*".
   */
  match: z.string().min(1),
  /** Ordered list of provider/model targets to try for a matching request. */
  targets: z
    .array(
      z.object({
        provider: z.string().min(1),
        model: z.string().min(1)
      })
    )
    .min(1)
});

const RetryConfigSchema = z.object({
  maxAttemptsPerTarget: z.number().int().min(1).default(2),
  backoffMs: z.number().int().min(0).default(500)
});

export const ConfigSchema = z.object({
  port: z.number().int().positive().default(8787),
  logLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  providers: z.array(ProviderConfigSchema).min(1),
  routes: z.array(RouteConfigSchema).min(1),
  retry: RetryConfigSchema.default({ maxAttemptsPerTarget: 2, backoffMs: 500 })
});

export type Config = z.infer<typeof ConfigSchema>;
export type ProviderConfig = z.infer<typeof ProviderConfigSchema>;
export type RouteConfig = z.infer<typeof RouteConfigSchema>;
