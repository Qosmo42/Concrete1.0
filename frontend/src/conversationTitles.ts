/**
 * Conversation titles — TypeScript twin of integration/conversation_titles.py.
 *
 * Used when a new conversation is created from the owner's first message, so the
 * stored title is already readable ("Review the auth flow") instead of the raw
 * first 48 characters ("python3 - <<'PY' import json…" or "hi"). When the first
 * message has no substantive prose (a greeting, a script) we store the neutral
 * "New conversation" placeholder and the server derives a display title later.
 */

const MAX_TITLE_CHARS = 56;

const GREETING_RE =
  /^(hi+|hello+|hey+|hiya|yo|howdy|good (morning|afternoon|evening)|thanks?( you)?|thank you|thx|ok(ay)?|cool|great|nice|sure|yes|no|yep|nope|test(ing)?|ping|are you there|you there|what are you doing|how are you( doing)?|what'?s up|sup)\b[\s!.?,]*(luna|sol|there|again|both|guys|all)?[\s!.?,]*$/i;

const SHELL_LINE_RE =
  /^\s*(\$\s|#!|(sudo|python3?|pip3?|npm|npx|node|git|cd|ls|rm|cp|mv|mkdir|cat|echo|export|source|curl|wget|chmod|chown|systemctl|journalctl|docker|make|bash|sh|zsh|grep|sed|awk|find|tail|head|kill|pkill|ps|uv|pytest|cargo|go|java|ssh|scp|tar|unzip|apt|apt-get|dnf|pacman)(\s|$))/;
const CODEISH_LINE_RE =
  /^\s*(import |from \S+ import |def |class |return\b|for .+ in .+:|if .+:|elif |else:|try:|except|with .+:|print\(|const |let |var |function |#include|[{}[\]();]+\s*$|\/\/|\/\*|\*\/)/;
const HEREDOC_RE = /<<-?\s*['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?/;
const FENCE_RE = /^\s*(```|~~~)/;
const POLITE_PREFIX_RE =
  /^(hi|hello|hey)?[\s,!]*(luna|sol)?[\s,!]*(please\s+|pls\s+|can you\s+|could you\s+|would you\s+|will you\s+|i want you to\s+|i'd like you to\s+|i would like you to\s+|i need you to\s+|help me\s+(to\s+)?|let'?s\s+)*/i;

export const PLACEHOLDER_TITLE = 'New conversation';

const normalizeWs = (t: string) => t.replace(/\s+/g, ' ').trim();

function looksLikePathOrSymbols(line: string): boolean {
  if (/^[~./A-Za-z0-9_-]+\/[~./A-Za-z0-9_\-/]*$/.test(line)) return true;
  const letters = (line.match(/[A-Za-z]/g) || []).length;
  return line.length >= 6 && letters / Math.max(1, line.length) < 0.45;
}

export function isGreeting(text: string): boolean {
  return GREETING_RE.test(normalizeWs(text));
}

export function stripCode(text: string): string {
  const out: string[] = [];
  let inFence = false;
  let heredocEnd: string | null = null;
  for (const raw of (text || '').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (heredocEnd !== null) {
      if (line.trim() === heredocEnd) heredocEnd = null;
      continue;
    }
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = HEREDOC_RE.exec(line);
    if (m) {
      heredocEnd = m[1];
      continue;
    }
    if (SHELL_LINE_RE.test(line) || CODEISH_LINE_RE.test(line)) continue;
    const stripped = line.trim();
    if (stripped && looksLikePathOrSymbols(stripped)) continue;
    out.push(line);
  }
  return out.join('\n');
}

function firstSentence(text: string): string {
  for (const para of text.split(/\n\s*\n/)) {
    const flat = normalizeWs(para.replace(/^\s*([-*+>]|\d+[.)])\s+/gm, ''));
    if (!flat) continue;
    for (const part of flat.split(/(?<=[.!?])\s+(?=[A-Z])/)) {
      if (part && !isGreeting(part)) return part;
    }
  }
  return '';
}

function shorten(text: string, limit = MAX_TITLE_CHARS): string {
  const t = text.replace(/^[\s\-–—:;,]+|[\s\-–—:;,]+$/g, '');
  if (t.length <= limit) return t;
  let cut = t.slice(0, limit + 1);
  const space = cut.lastIndexOf(' ');
  cut = space >= limit * 0.6 ? cut.slice(0, space) : cut.slice(0, limit);
  return `${cut.replace(/[\s,;:\-–—]+$/, '')}…`;
}

/** A concise title from the owner's message, or '' when it has no substantive prose. */
export function titleFromOwnerText(text: string): string {
  const sentence = firstSentence(stripCode(text));
  if (!sentence || isGreeting(sentence)) return '';
  const cleaned = sentence.replace(POLITE_PREFIX_RE, '').trim().replace(/[?.!]+$/, '').trim();
  if (cleaned.split(/\s+/).length < 2 || !/[A-Za-z]{3}/.test(cleaned)) return '';
  return shorten(cleaned.charAt(0).toUpperCase() + cleaned.slice(1));
}

/** Title stored when a conversation is created from its first message. */
export function deriveTitleFromPrompt(prompt: string): string {
  return titleFromOwnerText(prompt) || PLACEHOLDER_TITLE;
}

/** What the UI should call a conversation. */
export function conversationLabel(conv: { title?: string | null; display_title?: string | null } | null | undefined): string {
  if (!conv) return PLACEHOLDER_TITLE;
  return (conv.display_title || conv.title || PLACEHOLDER_TITLE).trim() || PLACEHOLDER_TITLE;
}

export type ConversationGroupKey = 'today' | 'yesterday' | 'week' | 'earlier';

export const CONVERSATION_GROUP_LABEL: Record<ConversationGroupKey, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'Previous 7 days',
  earlier: 'Earlier',
};

export function conversationGroup(iso: string | null | undefined, now: Date = new Date()): ConversationGroupKey {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return 'earlier';
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  if (t >= startToday) return 'today';
  if (t >= startToday - 86_400_000) return 'yesterday';
  if (t >= startToday - 7 * 86_400_000) return 'week';
  return 'earlier';
}

/**
 * Owner messages are typed in a plain textarea, so their line breaks are
 * meaningful. Pasted scripts/logs (mostly code-like lines, no fences) are shown
 * as a code block; other text keeps its single line breaks as hard breaks.
 */
export function prepareOwnerMarkdown(text: string): string {
  const raw = text || '';
  if (/^\s*(```|~~~)/m.test(raw)) return raw; // the owner already used markdown fences
  const lines = raw.split('\n');
  const nonEmpty = lines.filter((l) => l.trim());
  if (nonEmpty.length >= 2) {
    let heredocEnd: string | null = null;
    let codeLines = 0;
    for (const line of nonEmpty) {
      if (heredocEnd !== null) {
        codeLines += 1;
        if (line.trim() === heredocEnd) heredocEnd = null;
        continue;
      }
      const m = HEREDOC_RE.exec(line);
      if (m) {
        heredocEnd = m[1];
        codeLines += 1;
      } else if (SHELL_LINE_RE.test(line) || CODEISH_LINE_RE.test(line) || /^\s{2,}\S/.test(line)) {
        codeLines += 1;
      }
    }
    if (codeLines / nonEmpty.length >= 0.5) {
      const lang = /^\s*python3?\b/.test(nonEmpty[0]) && !HEREDOC_RE.test(nonEmpty[0]) ? 'python' : 'shell';
      return `\`\`\`${lang}\n${raw.replace(/\s+$/, '')}\n\`\`\``;
    }
  }
  // Keep the owner's single line breaks (markdown would otherwise join them).
  return raw.replace(/([^\n])\n(?=[^\n])/g, (_m, ch: string) => `${ch}  \n`);
}

/** Compact "when" for the sidebar: now, 5m, 2h, 3d, then a short date. */
export function shortRelativeTime(iso: string | null | undefined, now: Date = new Date()): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)}h`;
  if (mins < 7 * 24 * 60) return `${Math.floor(mins / (24 * 60))}d`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}
