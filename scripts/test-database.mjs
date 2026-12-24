import "dotenv/config";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const prismaCli = path.join(projectRoot, "node_modules", "prisma", "build", "index.js");
const vitestCli = path.join(projectRoot, "node_modules", "vitest", "vitest.mjs");

function dedicatedTestEnvironment() {
  const developmentUrl = new URL(process.env.DATABASE_URL ?? "");
  if (
    developmentUrl.protocol !== "postgresql:" ||
    developmentUrl.hostname !== "127.0.0.1" ||
    developmentUrl.port !== "55433" ||
    developmentUrl.pathname !== "/noqta_dev"
  ) {
    throw new Error("Refusing integration tests: .env must point to the dedicated local noqta_dev database.");
  }
  developmentUrl.pathname = "/noqta_test";
  return {
    ...process.env,
    DATABASE_URL: developmentUrl.toString(),
    NOQTA_RUN_DB_TESTS: "1",
  };
}

const environment = dedicatedTestEnvironment();
for (const [label, executable, args] of [
  ["Applying migrations to dedicated test database", process.execPath, [prismaCli, "migrate", "deploy"]],
  [
    "Running isolated product and sales API integration tests",
    process.execPath,
    [vitestCli, "run", "src/tests/product-api.integration.test.js", "src/tests/sales-api.integration.test.js"],
  ],
]) {
  console.info(label);
  const result = spawnSync(executable, args, { cwd: projectRoot, env: environment, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
