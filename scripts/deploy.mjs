import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { build, publishPages } from "./release.mjs";

export function checkTargets(queue, pages, spec) {
  if (
    pages?.production_branch !== "master" ||
    !pages.domains?.includes("bakaraoke.app")
  )
    throw Error("Wrong Pages domain or production branch");
  const names = new Set(spec.functions.map((f) => f.identifier));
  if (
    spec.url !== queue.url ||
    !names.has("queue.js:request") ||
    !names.has("cloud.js:run")
  )
    throw Error("Expected the existing production request queue");
}

async function deploy(checkOnly) {
  const { PAGES_PROJECT, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN } = {
    ...(existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {}),
    ...process.env,
  };
  if (
    !/^[a-z0-9][a-z0-9-]{0,57}$/.test(PAGES_PROJECT ?? "") ||
    !CLOUDFLARE_ACCOUNT_ID ||
    !CLOUDFLARE_API_TOKEN
  )
    throw Error("Set the Pages project, Cloudflare account ID and API token");

  // Build once. Use the queue URL in the actual approved player bundle.
  const site = await build(false);
  const { queue } = JSON.parse(readFileSync(`${site}/tracks.json`, "utf8"));
  if (!queue) throw Error("Production needs the request queue and Turnstile");
  const deployment = "prod:" + new URL(queue.url).hostname.split(".")[0];
  const { PATH, HOME, CONVEX_DEPLOY_KEY } = process.env;
  if (CONVEX_DEPLOY_KEY && !CONVEX_DEPLOY_KEY.startsWith(deployment + "|"))
    throw Error("Deploy key does not match the production queue");
  const convex = (args, stdio = "inherit") =>
    execFileSync("pnpm", ["--dir", "apps/queue", "exec", "convex", ...args], {
      env: { PATH, HOME, CONVEX_DEPLOYMENT: deployment, CONVEX_DEPLOY_KEY },
      encoding: "utf8",
      stdio,
    });
  const spec = () => JSON.parse(convex(["function-spec", "--prod"], "pipe"));
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/pages/projects/${PAGES_PROJECT}`,
    {
      headers: { Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` },
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    },
  );
  if (!response.ok) throw Error(`Pages preflight failed (${response.status})`);
  const { result: pages } = await response.json();
  checkTargets(queue, pages, spec());
  console.log("Verified the production queue and bakaraoke.app on master.");
  if (checkOnly) return;

  // Check the CLI's resolved URL again at the point of deployment.
  convex([
    "deploy",
    "--typecheck",
    "enable",
    "--codegen",
    "disable",
    "--cmd-url-env-var-name",
    "DEPLOY_TARGET",
    "--cmd",
    `test "$DEPLOY_TARGET" = "${queue.url}"`,
  ]);
  const deployed = spec();
  checkTargets(queue, pages, deployed);
  if (!deployed.functions.some((f) => f.identifier === "queue.js:dispatch"))
    throw Error("Queue dispatcher not found after deploy; Pages not published");
  publishPages(site, {
    PATH,
    HOME,
    PAGES_PROJECT,
    CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN,
  });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--check"))
    throw Error("Usage: pnpm deploy:production [--check]");
  await deploy(args[0] === "--check");
}
