import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

config({
  path: ".env.production.remote",
  override: true,
});

const databaseUrl = env("DIRECT_URL");

if (!new URL(databaseUrl).hostname.endsWith(".neon.tech")) {
  throw new Error("Expected a Neon production database.");
}

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
  },

  datasource: {
    url: databaseUrl,
  },
});