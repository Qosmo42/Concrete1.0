import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

config({
  path: ".env.test",
  override: true,
});

const databaseUrl = env("DATABASE_URL");

if (
  new URL(databaseUrl).pathname !== "/campusmart_test"
) {
  throw new Error(
    "Test configuration must use campusmart_test."
  );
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