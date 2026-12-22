import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { mediaOrigin, remoteMediaOrigin, renditions } from "../src/media.js";

const allowedPaths = new Set(
  Object.values(renditions).flatMap((choices) =>
    choices.map(([, path]) => path),
  ),
);
const immutableCache = "public, max-age=31536000, immutable";

function parseRange(header, size) {
  if (!header) return { status: 200, start: 0, end: size - 1 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;

  let start;
  let end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  }
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= size ||
    start > end
  ) {
    return null;
  }
  return { status: 206, start, end };
}

function redirectRemote(response, relativePath) {
  response.writeHead(302, {
    Location: remoteMediaOrigin + relativePath,
    "Cache-Control": "no-store",
  });
  response.end();
}

export function mediaCache(directory) {
  const cacheDirectory = resolve(directory, "media");

  async function handle(request, response, next) {
    const pathname = request.url?.split("?", 1)[0] ?? "";
    if (!pathname.startsWith(mediaOrigin)) {
      next();
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }
    const relativePath = pathname.slice(mediaOrigin.length);
    if (!allowedPaths.has(relativePath)) {
      response.writeHead(404, { "Cache-Control": "no-store" });
      response.end();
      return;
    }

    const filePath = resolve(cacheDirectory, relativePath.replaceAll("/", "-"));
    let info;
    try {
      info = await stat(filePath);
    } catch {
      redirectRemote(response, relativePath);
      return;
    }
    if (!info.isFile() || info.size === 0) {
      redirectRemote(response, relativePath);
      return;
    }

    const range = parseRange(request.headers.range, info.size);
    if (!range) {
      response.writeHead(416, {
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes */${info.size}`,
        "Cache-Control": "no-store",
      });
      response.end();
      return;
    }

    const headers = {
      "Accept-Ranges": "bytes",
      "Content-Type": "video/mp4",
      "Content-Length": range.end - range.start + 1,
      "Cache-Control": immutableCache,
    };
    if (range.status === 206) {
      headers["Content-Range"] =
        `bytes ${range.start}-${range.end}/${info.size}`;
    }
    response.writeHead(range.status, headers);
    if (request.method === "HEAD") {
      response.end();
      return;
    }

    const stream = createReadStream(filePath, {
      start: range.start,
      end: range.end,
    });
    const cleanup = () => stream.destroy();
    response.on("close", cleanup);
    stream.on("error", () => {
      response.off("close", cleanup);
      if (!response.headersSent) {
        response.writeHead(500);
        response.end();
      } else {
        response.destroy();
      }
    });
    stream.pipe(response);
  }

  return { handle };
}
