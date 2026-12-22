import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface Config {
  port: number;
  databasePath: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  routerModel: string;
}

export function loadConfig(): Config {
  const envPath = path.resolve(".env");
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match || process.env[match[1]] !== undefined) continue;
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }

  return {
    port: Number(process.env.PORT ?? 3000),
    databasePath: path.resolve("data/nova.db"),
    apiKey: process.env.OPENAI_API_KEY ?? "",
    baseUrl: (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, ""),
    model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
    routerModel: process.env.NOVA_ROUTER_MODEL || process.env.OPENAI_MODEL || "gpt-4.1-mini",
  };
}
