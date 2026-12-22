import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const visitorIdPattern = /^[a-f\d]{32}$/;
const maxBytes = 256;

function send(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(payload));
}

function openCounter(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(resolve(directory, "reveals.sqlite"));
  try {
    database.exec(`
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY) WITHOUT ROWID;
    `);
    const insert = database.prepare(
      "INSERT OR IGNORE INTO visitors (id) VALUES (?)",
    );
    const count = database.prepare("SELECT COUNT(*) AS total FROM visitors");
    return {
      record(visitorId) {
        insert.run(visitorId);
        return count.get();
      },
      close: () => database.close(),
    };
  } catch (error) {
    database.close();
    throw error;
  }
}

async function readRequest(request) {
  const chunks = [];
  let size = 0;
  for await (const bytes of request.iterator({ destroyOnReturn: false })) {
    size += bytes.length;
    if (size > maxBytes) {
      request.resume();
      return undefined;
    }
    chunks.push(bytes);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sameOrigin(headers) {
  const origin = headers.origin;
  const host = headers.host;
  if (headers["sec-fetch-site"] && headers["sec-fetch-site"] !== "same-origin")
    return false;
  return !origin || origin === `http://${host}` || origin === `https://${host}`;
}

export function revealCounter(directory) {
  let counter;

  async function handle(request, response, next) {
    if (request.url !== "/api/reveal") {
      next();
      return;
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      send(response, 405, { error: "Use POST." });
      return;
    }
    if (!sameOrigin(request.headers)) {
      send(response, 403, { error: "Use the local site." });
      return;
    }
    if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
      send(response, 415, { error: "Use JSON." });
      return;
    }
    let data;
    try {
      data = await readRequest(request);
    } catch {
      send(response, 400, { error: "Invalid report." });
      return;
    }
    if (data === undefined) {
      send(response, 413, { error: "Report too large." });
      return;
    }
    const id = data?.visitorId;
    if (typeof id !== "string" || !visitorIdPattern.test(id)) {
      send(response, 400, { error: "Invalid visitor identifier." });
      return;
    }
    try {
      counter ??= openCounter(directory);
      send(response, 200, counter.record(id));
    } catch {
      send(response, 503, { error: "Count unavailable." });
    }
  }
  return { handle, close: () => counter?.close() };
}
