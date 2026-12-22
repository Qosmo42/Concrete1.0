import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const EnvSchema = z.object({
  AGENT_BOARD_HOST: z.string().min(1).default("127.0.0.1"),
  AGENT_BOARD_PORT: z.coerce.number().int().min(1).max(65_535).default(7420),
  AGENT_BOARD_DATA_DIR: z.string().min(1).optional(),
  AGENT_BOARD_TOKEN: z
    .string()
    .min(16, "AGENT_BOARD_TOKEN must be at least 16 characters")
    .optional(),
  AGENT_BOARD_WEB_DIST: z.string().min(1).optional(),
});

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  dbPath: string;
  /** When set, every API and MCP request must present it. */
  token: string | undefined;
  /** Built web app to serve, if any. */
  webDist: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  const vars = parsed.data;
  const dataDir = resolve(vars.AGENT_BOARD_DATA_DIR ?? join(homedir(), ".agent-board"));
  const bundledWeb = fileURLToPath(new URL("../../web/dist", import.meta.url));
  const webDist = vars.AGENT_BOARD_WEB_DIST ?? (existsSync(bundledWeb) ? bundledWeb : undefined);
  return {
    host: vars.AGENT_BOARD_HOST,
    port: vars.AGENT_BOARD_PORT,
    dataDir,
    dbPath: join(dataDir, "board.db"),
    token: vars.AGENT_BOARD_TOKEN || undefined,
    webDist: webDist ? resolve(webDist) : undefined,
  };
}

export const isLoopback = (host: string) =>
  host === "127.0.0.1" || host === "::1" || host === "localhost";
