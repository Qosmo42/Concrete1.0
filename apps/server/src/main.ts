import { BoardService } from "./board/service.js";
import { isLoopback, loadConfig } from "./config.js";
import { openDatabase } from "./db/database.js";
import { createBoardServer } from "./server.js";

const VERSION = "0.1.0";

function main(): void {
  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  const service = new BoardService(db);
  const server = createBoardServer({
    service,
    token: config.token,
    webDist: config.webDist,
    version: VERSION,
  });

  if (!isLoopback(config.host) && !config.token) {
    console.warn(
      `agent-board: listening on ${config.host} without AGENT_BOARD_TOKEN. Anyone who can reach ` +
        "this address can read and change the board. Only do this on a private network.",
    );
  }

  server.listen(config.port, config.host, () => {
    const host = config.host.includes(":") ? `[${config.host}]` : config.host;
    console.info(`agent-board ${VERSION} on http://${host}:${config.port}`);
    console.info(`  data:  ${config.dbPath}`);
    console.info(`  mcp:   http://${host}:${config.port}/mcp`);
    console.info(
      `  web:   ${config.webDist ?? "not built (run `bun run build`, or use `bun run dev`)"}`,
    );
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
    server.closeAllConnections();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
