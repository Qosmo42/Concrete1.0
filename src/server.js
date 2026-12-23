import { createServer } from "node:http";
import { assertProductionSecrets, env } from "./config/env.js";
import { connectDatabases, disconnectDatabases } from "./config/db.js";
import { initAuth } from "./config/auth.js";
import { createApp } from "./app.js";

async function bootstrap() {
  assertProductionSecrets();
  await connectDatabases();
  initAuth();

  const server = createServer(createApp());
  server.listen(env.port, () => {
    console.info(`[server] KrishiHaat API running at ${env.apiUrl}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await disconnectDatabases();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((error) => {
  console.error("[server] failed to start:", error.message);
  process.exit(1);
});
