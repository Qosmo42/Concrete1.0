import http from "http";
import { app } from "./app";
import { env } from "./config/env";
import { initSockets } from "./sockets";

const server = http.createServer(app);
initSockets(server);

server.listen(env.port, () => {
  console.log(`ShopAI Backend listening on http://localhost:${env.port}`);
});
