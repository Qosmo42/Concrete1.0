/** Send a payload to a Discord webhook, optionally with a file attachment. */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { DiscordPayload } from "./payload.js";

export class SendError extends Error {}

export interface SendResult {
  status: number;
  ok: boolean;
}

export interface SendOptions {
  /** Path to a file to attach, if any. */
  filePath?: string;
  /** Wait for Discord to return the created message (adds ?wait=true). */
  wait?: boolean;
  /** Injectable fetch, mainly for testing. Defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

function assertWebhookUrl(url: string): void {
  if (!/^https:\/\/(.*\.)?discord(app)?\.com\/api\/webhooks\//.test(url)) {
    throw new SendError(
      "That does not look like a Discord webhook URL " +
        "(expected https://discord.com/api/webhooks/...).",
    );
  }
}

export async function sendWebhook(
  webhookUrl: string,
  payload: DiscordPayload,
  opts: SendOptions = {},
): Promise<SendResult> {
  assertWebhookUrl(webhookUrl);
  const doFetch = opts.fetchImpl ?? fetch;
  const url = opts.wait ? `${webhookUrl}?wait=true` : webhookUrl;

  let response: Response;

  if (opts.filePath) {
    const buf = readFileSync(opts.filePath);
    const form = new FormData();
    form.append("payload_json", JSON.stringify(payload));
    form.append(
      "files[0]",
      new Blob([buf]),
      basename(opts.filePath),
    );
    response = await doFetch(url, { method: "POST", body: form });
  } else {
    response = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new SendError(
      `Discord returned HTTP ${response.status}${body ? `: ${body}` : ""}`,
    );
  }

  return { status: response.status, ok: response.ok };
}
