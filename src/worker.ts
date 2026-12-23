// The detached worker gets its first edit over private parent IPC. Open the
// index only once, immediately before dispatching that request.
import { CodeAtlas } from "./index.js";
import { serve } from "./daemon.js";

if (!process.send) throw Error("Expected a parent IPC channel");
process.once("message", (body) => {
  if (typeof body !== "string") throw Error("Invalid initial request");
  serve(CodeAtlas.open(), 300, body);
});
