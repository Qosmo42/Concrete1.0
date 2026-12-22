import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/**
 * Serves the built single-page app. Unknown paths fall back to index.html so client-side
 * routes work. Paths are normalised and kept inside `root`.
 */
export async function serveSpa(root: string, pathname: string): Promise<Response> {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  const target = join(root, safe);
  if (target !== root && !target.startsWith(root + sep)) {
    return new Response("Not found", { status: 404 });
  }
  const file = (await isFile(target)) ? target : join(root, "index.html");
  const body = await readFile(file);
  const isAsset = file.includes(`${sep}assets${sep}`);
  return new Response(body, {
    headers: {
      "content-type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": isAsset ? "public, max-age=31536000, immutable" : "no-cache",
    },
  });
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}
