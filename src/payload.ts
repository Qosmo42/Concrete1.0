/** Build a Discord webhook payload from high-level options. */

const NAMED_COLORS: Record<string, number> = {
  default: 0x5865f2,
  blurple: 0x5865f2,
  green: 0x57f287,
  success: 0x57f287,
  red: 0xed4245,
  error: 0xed4245,
  danger: 0xed4245,
  yellow: 0xfee75c,
  warning: 0xfee75c,
  orange: 0xe67e22,
  blue: 0x3498db,
  purple: 0x9b59b6,
  grey: 0x95a5a6,
  gray: 0x95a5a6,
  black: 0x000000,
  white: 0xffffff,
};

export class PayloadError extends Error {}

/** Parse a color given as a name (`green`) or hex (`#57F287` / `57F287`). */
export function parseColor(input: string): number {
  const key = input.toLowerCase().trim();
  if (key in NAMED_COLORS) return NAMED_COLORS[key];
  const hex = key.replace(/^#/, "");
  if (/^[0-9a-f]{6}$/.test(hex)) return parseInt(hex, 16);
  throw new PayloadError(
    `Invalid color "${input}" (use a name like "green" or a hex like "#57F287").`,
  );
}

export interface EmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface PayloadOptions {
  content?: string;
  username?: string;
  avatarUrl?: string;
  title?: string;
  description?: string;
  color?: string;
  url?: string;
  footer?: string;
  fields?: EmbedField[];
  timestamp?: boolean;
}

export interface DiscordPayload {
  content?: string;
  username?: string;
  avatar_url?: string;
  embeds?: unknown[];
}

/** Parse a "Name=Value" (optionally "Name=Value=inline") field spec. */
export function parseField(spec: string): EmbedField {
  const eq = spec.indexOf("=");
  if (eq === -1) {
    throw new PayloadError(`Invalid --field "${spec}" (expected Name=Value).`);
  }
  const name = spec.slice(0, eq).trim();
  let value = spec.slice(eq + 1);
  let inline = false;
  // Trailing "=inline" marks the field inline.
  if (value.endsWith("=inline")) {
    inline = true;
    value = value.slice(0, -"=inline".length);
  }
  if (!name) throw new PayloadError(`Field name is empty in "${spec}".`);
  return { name, value: value.trim(), inline };
}

export function buildPayload(opts: PayloadOptions): DiscordPayload {
  const payload: DiscordPayload = {};

  if (opts.content) payload.content = opts.content;
  if (opts.username) payload.username = opts.username;
  if (opts.avatarUrl) payload.avatar_url = opts.avatarUrl;

  const hasEmbed =
    opts.title ||
    opts.description ||
    opts.color ||
    opts.url ||
    opts.footer ||
    (opts.fields && opts.fields.length > 0);

  if (hasEmbed) {
    const embed: Record<string, unknown> = {};
    if (opts.title) embed.title = opts.title;
    if (opts.description) embed.description = opts.description;
    if (opts.url) embed.url = opts.url;
    if (opts.color) embed.color = parseColor(opts.color);
    if (opts.footer) embed.footer = { text: opts.footer };
    if (opts.fields && opts.fields.length > 0) embed.fields = opts.fields;
    if (opts.timestamp) embed.timestamp = new Date().toISOString();
    payload.embeds = [embed];
  }

  if (!payload.content && !payload.embeds) {
    throw new PayloadError(
      "Nothing to send: provide --content and/or embed options (--title, --description, …).",
    );
  }

  return payload;
}
