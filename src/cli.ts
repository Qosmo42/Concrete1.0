#!/usr/bin/env node
/** Command-line interface for discord-webhook-cli. */
import { readFileSync } from "node:fs";
import { loadEnv } from "./env.js";
import { buildPayload, parseField, PayloadError } from "./payload.js";
import type { EmbedField, PayloadOptions } from "./payload.js";
import { sendWebhook, SendError } from "./send.js";

const VERSION = "1.0.0";

const HELP = `discord-webhook - send Discord messages/embeds from the terminal

Usage:
  discord-webhook [options]

Message:
  -c, --content <text>     Plain message content ("-" reads from stdin)
  -u, --username <name>    Override the webhook's display name
      --avatar <url>       Override the webhook's avatar

Embed:
  -t, --title <text>       Embed title
  -d, --description <text> Embed description ("-" reads from stdin)
      --color <c>          Embed color: name (green) or hex (#57F287)
      --url <url>          Make the title a link
      --footer <text>      Embed footer text
  -f, --field <Name=Value> Add a field (repeatable; append "=inline" for inline)
      --timestamp          Add the current time to the embed

Target & behaviour:
  -w, --webhook <url>      Webhook URL (or set DISCORD_WEBHOOK_URL / .env)
      --file <path>        Attach a file
      --wait               Wait for Discord to confirm the message
      --dry-run            Print the payload JSON instead of sending
  -h, --help               Show this help
  -v, --version            Show version

Examples:
  discord-webhook -c "Deploy finished :rocket:"
  discord-webhook -t "Backup" -d "Nightly backup OK" --color green --timestamp
  echo "log output" | discord-webhook -t "Report" -d -
  discord-webhook -t "Build" -f "Status=passing=inline" -f "Branch=main=inline"
`;

interface CliOptions extends PayloadOptions {
  webhook?: string;
  file?: string;
  wait: boolean;
  dryRun: boolean;
}

function fail(message: string): never {
  process.stderr.write(`discord-webhook: ${message}\n`);
  process.exit(1);
}

function need(argv: string[], i: number, flag: string): string {
  const v = argv[i];
  if (v === undefined) fail(`${flag} expects a value.`);
  return v;
}

function readStdin(): string {
  try {
    return readFileSync(0, "utf8").replace(/\n$/, "");
  } catch {
    return "";
  }
}

function parseArgs(argv: string[]): CliOptions {
  const o: CliOptions = { wait: false, dryRun: false, fields: [] };
  const fields: EmbedField[] = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "-h": case "--help": process.stdout.write(HELP); process.exit(0); break;
      case "-v": case "--version": process.stdout.write(VERSION + "\n"); process.exit(0); break;
      case "-c": case "--content": o.content = need(argv, ++i, a); break;
      case "-u": case "--username": o.username = need(argv, ++i, a); break;
      case "--avatar": o.avatarUrl = need(argv, ++i, a); break;
      case "-t": case "--title": o.title = need(argv, ++i, a); break;
      case "-d": case "--description": o.description = need(argv, ++i, a); break;
      case "--color": o.color = need(argv, ++i, a); break;
      case "--url": o.url = need(argv, ++i, a); break;
      case "--footer": o.footer = need(argv, ++i, a); break;
      case "--timestamp": o.timestamp = true; break;
      case "-f": case "--field":
        try {
          fields.push(parseField(need(argv, ++i, a)));
        } catch (e) {
          fail((e as Error).message);
        }
        break;
      case "-w": case "--webhook": o.webhook = need(argv, ++i, a); break;
      case "--file": o.file = need(argv, ++i, a); break;
      case "--wait": o.wait = true; break;
      case "--dry-run": o.dryRun = true; break;
      default:
        fail(`Unknown option "${a}". Try --help.`);
    }
  }

  o.fields = fields;
  return o;
}

async function main(): Promise<void> {
  loadEnv();
  const o = parseArgs(process.argv.slice(2));

  // "-" means read from stdin.
  if (o.content === "-") o.content = readStdin();
  if (o.description === "-") o.description = readStdin();

  let payload;
  try {
    payload = buildPayload(o);
  } catch (e) {
    if (e instanceof PayloadError) fail(e.message);
    throw e;
  }

  if (o.dryRun) {
    process.stdout.write(JSON.stringify(payload, null, 2) + "\n");
    return;
  }

  const webhook = o.webhook ?? process.env.DISCORD_WEBHOOK_URL;
  if (!webhook) {
    fail(
      "No webhook URL. Pass --webhook, set DISCORD_WEBHOOK_URL, or add it to .env.",
    );
  }

  try {
    const res = await sendWebhook(webhook, payload, {
      filePath: o.file,
      wait: o.wait,
    });
    process.stdout.write(`Sent. (HTTP ${res.status})\n`);
  } catch (e) {
    if (e instanceof SendError) fail(e.message);
    throw e;
  }
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
