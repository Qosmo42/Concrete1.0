// Browser mode: `npm run web`, then open the printed address in Chrome, Edge or Firefox.
// Handy for writing effects on any system. Audio comes from an input device or the built-in demo signal
// (in Chrome you can also share a tab or the screen with "Share system audio").
import { startServer } from "./server.js";

const port = Number(process.env.PORT) || 5173;
const server = await startServer({ port });
console.log(`loopscope is running at http://127.0.0.1:${server.port}`);
console.log("Edit or add a file in /effects and the page updates by itself. Stop with Ctrl+C.");
