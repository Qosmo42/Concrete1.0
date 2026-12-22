import { validateEnv } from "@/lib/env";

export function register(): void {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const result = validateEnv();

  for (const warning of result.warnings) {
    console.warn(`[Startup Env Warning]: ${warning}`);
  }

  for (const error of result.errors) {
    console.error(`[Startup Env Error]: ${error}`);
  }
}
