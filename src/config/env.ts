import { z } from "zod";

/**
 * Public environment variables, safe to import anywhere.
 *
 * Next.js inlines `NEXT_PUBLIC_*` values at build time, so each one has to be
 * written out as `process.env.NAME`. Put secrets in a separate module that
 * starts with `import "server-only"`.
 */
const envSchema = z.object({
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
});

export const env = envSchema.parse({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});
