/** Runs the poller as a service: `node cli.ts <config.yaml>` scrapes each target when it is due, reloading the config when its file changes. */
import { readFile } from "node:fs/promises";
import { ConfigError, createPoller, parseConfig } from "./index.ts";

/** How often the poller looks for what is due; intervals are whole seconds or more. */
const TICK_MS = 1_000;

const [configPath] = process.argv.slice(2);
if (!configPath) throw new Error("usage: cli.ts <config.yaml>");

let configText = await readFile(configPath, "utf8");
const poller = createPoller({ config: parseConfig(configText), fetch: globalThis.fetch });

/** The text last found wrong, so that it is reported once. */
let refused: string | undefined;

/** Re-reads the file each tick. A changed file that fails to parse is reported, and the last good config keeps running. */
const reloadIfChanged = async () => {
  const text = await readFile(configPath, "utf8");
  if (text === configText || text === refused) return;
  try {
    poller.reload(parseConfig(text));
    configText = text;
    console.error(`config reloaded from ${configPath}`);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    refused = text;
    console.error(`config error in ${configPath}, ${error.message}; keeping the previous config`);
  }
};

const pollSafely = () =>
  reloadIfChanged()
    .then(() => poller.pollOnce())
    .then(
      (problems) => problems.forEach((message) => console.error(message)),
      (error: unknown) => console.error(error),
    );
await pollSafely();
setInterval(pollSafely, TICK_MS);
