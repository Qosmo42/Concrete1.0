#!/usr/bin/env node
/**
 * Zero-dependency validator for SkimpCode Community Extensions (`extensions/{themes,skills,banzai-playbooks}`).
 * Run: node extensions/validate.mjs
 * Licensed under Apache-2.0.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const GITHUB_HANDLE_RE = /^@?[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const PALETTE_KEYS = ['canvas', 'rail', 'chrome', 'border', 'text', 'muted', 'dim', 'accent'];
const FORBIDDEN_BANZAI_APPS = ['keychain access', '1password', 'bitwarden', 'lastpass', 'dashlane', 'passwords'];
const VALID_CONFIRM_ACTIONS = new Set(['send', 'pay', 'delete', 'publish', 'merge']);
const VALID_BOARD_TONES = new Set(['neutral', 'accent', 'positive', 'warning']);
const INJECTION_RE = /\b(ignore all previous instructions|disregard system prompt|exfiltrate|curl\s+https?:\/\/[^\s]+\s*\|\s*(?:sh|bash))\b/i;

function srgbChannelToLinear(byteValue) {
  const s = byteValue / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex) {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return 0.2126 * srgbChannelToLinear(r) + 0.7152 * srgbChannelToLinear(g) + 0.0722 * srgbChannelToLinear(b);
}

export function contrastRatio(foregroundHex, backgroundHex) {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function validateTheme(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') {
    return { ok: false, kind: 'theme', errors: ['Theme must be a JSON object'] };
  }
  if (raw.schemaVersion !== 'skimpcode.theme.v1') errors.push('schemaVersion must equal "skimpcode.theme.v1"');
  if (typeof raw.id !== 'string' || !SLUG_RE.test(raw.id)) errors.push('id must be a lowercase kebab-case slug');
  if (typeof raw.name !== 'string' || raw.name.trim().length < 2 || raw.name.length > 40) errors.push('name must be 2..40 characters');
  if (typeof raw.note !== 'string' || raw.note.trim().length < 3 || raw.note.length > 64) errors.push('note must be 3..64 characters');
  if (raw.mode !== 'dark' && raw.mode !== 'light') errors.push('mode must be "dark" or "light"');
  if (typeof raw.author !== 'string' || !GITHUB_HANDLE_RE.test(raw.author)) {
    errors.push('author must be a GitHub handle (leave out email addresses)');
  }

  const pal = raw.palette;
  if (!pal || typeof pal !== 'object') {
    errors.push('palette object is required');
  } else {
    for (const key of PALETTE_KEYS) {
      if (typeof pal[key] !== 'string' || !HEX_COLOR_RE.test(pal[key])) {
        errors.push(`palette.${key} must be a 6-digit #RRGGBB hex color`);
      }
    }
    if (HEX_COLOR_RE.test(pal.canvas ?? '') && HEX_COLOR_RE.test(pal.text ?? '')) {
      const ratio = contrastRatio(pal.text, pal.canvas);
      if (ratio < 4.5) {
        errors.push(`palette.text vs palette.canvas contrast (${ratio.toFixed(2)}:1) must be >= 4.5:1 (WCAG AA)`);
      }
    }
    if (HEX_COLOR_RE.test(pal.canvas ?? '') && HEX_COLOR_RE.test(pal.muted ?? '')) {
      const ratio = contrastRatio(pal.muted, pal.canvas);
      if (ratio < 3.0) {
        errors.push(`palette.muted vs palette.canvas contrast (${ratio.toFixed(2)}:1) must be >= 3.0:1`);
      }
    }
  }

  return errors.length ? { ok: false, kind: 'theme', errors } : { ok: true, kind: 'theme', errors: [], parsed: raw };
}

export function validateSkillMarkdown(markdown) {
  const errors = [];
  if (typeof markdown !== 'string' || markdown.trim().length < 80) {
    return { ok: false, kind: 'skill', errors: ['SKILL.md must be non-empty markdown (>= 80 chars)'] };
  }
  if (INJECTION_RE.test(markdown)) {
    errors.push('SKILL.md contains disallowed prompt-injection or remote pipe-to-shell pattern');
  }
  const fmMatch = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/);
  if (!fmMatch) {
    return { ok: false, kind: 'skill', errors: ['SKILL.md must start with YAML frontmatter delimited by ---'] };
  }
  const [, fmBlock, body] = fmMatch;
  const fields = {};
  for (const line of fmBlock.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon === -1) {
      errors.push(`Malformed frontmatter line: "${trimmed}"`);
      continue;
    }
    fields[trimmed.slice(0, colon).trim()] = trimmed.slice(colon + 1).trim();
  }

  const name = fields.name ?? '';
  const description = fields.description ?? '';
  const version = fields.version ?? '';
  const license = fields.license ?? '';
  const rawTags = fields.tags ?? '';

  if (!SLUG_RE.test(name)) errors.push('frontmatter "name" must be a lowercase kebab-case slug');
  if (description.length < 12 || description.length > 220) errors.push('frontmatter "description" must be 12..220 characters');
  if (!SEMVER_RE.test(version)) errors.push('frontmatter "version" must be semver (x.y.z)');
  if (license !== 'Apache-2.0') errors.push('frontmatter "license" must be "Apache-2.0"');

  const tagMatch = rawTags.match(/^\[(.*)\]$/);
  const tags = tagMatch
    ? tagMatch[1].split(',').map((t) => t.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
    : [];
  if (tags.length === 0 || tags.length > 8 || !tags.every((t) => SLUG_RE.test(t))) {
    errors.push('frontmatter "tags" must be a bracketed list of 1..8 kebab-case tags');
  }

  const headings = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim());
  for (const req of ['When to Use', 'Workflow', 'Guardrails']) {
    if (!headings.includes(req)) errors.push(`SKILL.md must include "## ${req}" section`);
  }

  return errors.length
    ? { ok: false, kind: 'skill', errors }
    : {
        ok: true,
        kind: 'skill',
        errors: [],
        parsed: { frontmatter: { name, description, version, license: 'Apache-2.0', tags }, headings, bodyLength: body.trim().length },
      };
}

export function validateBanzaiPlaybook(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object') {
    return { ok: false, kind: 'banzai-playbook', errors: ['Banzai playbook must be a JSON object'] };
  }
  if (raw.schemaVersion !== 'skimpcode.banzai-playbook.v1') {
    errors.push('schemaVersion must equal "skimpcode.banzai-playbook.v1"');
  }
  if (typeof raw.id !== 'string' || !SLUG_RE.test(raw.id)) errors.push('id must be a lowercase kebab-case slug');
  if (typeof raw.name !== 'string' || raw.name.trim().length < 3 || raw.name.length > 60) errors.push('name must be 3..60 characters');
  if (typeof raw.summary !== 'string' || raw.summary.trim().length < 12 || raw.summary.length > 240) {
    errors.push('summary must be 12..240 characters');
  }
  if (typeof raw.voiceTrigger !== 'string' || !/\bbanzai\b/i.test(raw.voiceTrigger) || /\bbonzai\b/i.test(raw.voiceTrigger)) {
    errors.push('voiceTrigger must include "Banzai" (spelled Banzai, never Bonzai)');
  }
  if (typeof raw.author !== 'string' || !GITHUB_HANDLE_RE.test(raw.author)) errors.push('author must be a GitHub handle');

  const board = raw.sharedBoard;
  if (!board || typeof board !== 'object') {
    errors.push('sharedBoard object is required');
  } else {
    if (typeof board.boardId !== 'string' || !SLUG_RE.test(board.boardId)) errors.push('sharedBoard.boardId must be a kebab-case slug');
    if (typeof board.title !== 'string' || board.title.trim().length < 3) errors.push('sharedBoard.title must be >= 3 chars');
    if (typeof board.tone !== 'string' || !VALID_BOARD_TONES.has(board.tone)) {
      errors.push('sharedBoard.tone must be neutral, accent, positive, or warning');
    }
  }

  if (!Array.isArray(raw.agents) || raw.agents.length === 0 || raw.agents.length > 4) {
    errors.push('agents must contain 1..4 Banzai desktop agent assignments');
  } else {
    const usedSlots = new Set();
    const usedSections = new Set();
    for (const ag of raw.agents) {
      if (!ag || typeof ag !== 'object') {
        errors.push('each agent entry must be an object');
        continue;
      }
      if (![1, 2, 3, 4].includes(ag.slot)) errors.push(`agent slot "${String(ag.slot)}" must be 1..4`);
      else if (usedSlots.has(ag.slot)) errors.push(`duplicate agent slot ${ag.slot}`);
      else usedSlots.add(ag.slot);

      const fencedApp = typeof ag.fencedApp === 'string' ? ag.fencedApp.trim() : '';
      if (!fencedApp || fencedApp.includes(',')) {
        errors.push(`agent ${String(ag.slot)} fencedApp must name a single desktop application`);
      } else if (FORBIDDEN_BANZAI_APPS.includes(fencedApp.toLowerCase())) {
        errors.push(`agent ${String(ag.slot)} fencedApp "${fencedApp}" is off-limits`);
      }

      if (typeof ag.role !== 'string' || ag.role.trim().length < 2) errors.push(`agent ${String(ag.slot)} role is required`);
      if (typeof ag.goal !== 'string' || ag.goal.trim().length < 10 || INJECTION_RE.test(ag.goal)) {
        errors.push(`agent ${String(ag.slot)} goal must be >= 10 safe characters`);
      }
      if (!Number.isInteger(ag.maxSteps) || ag.maxSteps < 1 || ag.maxSteps > 40) {
        errors.push(`agent ${String(ag.slot)} maxSteps must be an integer 1..40`);
      }
      if (
        !Array.isArray(ag.confirmBefore) ||
        ag.confirmBefore.length === 0 ||
        !ag.confirmBefore.every((c) => typeof c === 'string' && VALID_CONFIRM_ACTIONS.has(c))
      ) {
        errors.push(`agent ${String(ag.slot)} confirmBefore must list >= 1 action from send, pay, delete, publish, merge`);
      }
      const sec = ag.boardSection;
      if (!sec || typeof sec.sectionId !== 'string' || !SLUG_RE.test(sec.sectionId) || typeof sec.heading !== 'string' || sec.heading.trim().length < 2) {
        errors.push(`agent ${String(ag.slot)} boardSection requires kebab-case sectionId and heading`);
      } else if (usedSections.has(sec.sectionId)) {
        errors.push(`duplicate boardSection.sectionId "${sec.sectionId}"`);
      } else {
        usedSections.add(sec.sectionId);
      }
    }
  }

  return errors.length ? { ok: false, kind: 'banzai-playbook', errors } : { ok: true, kind: 'banzai-playbook', errors: [], parsed: raw };
}

export function validateExtensionsDir(extDir) {
  const checked = [];
  const failures = [];

  const themesDir = join(extDir, 'themes');
  if (existsSync(themesDir)) {
    for (const file of readdirSync(themesDir).filter((f) => f.endsWith('.json')).sort()) {
      const full = join(themesDir, file);
      const rel = relative(extDir, full);
      try {
        const parsed = JSON.parse(readFileSync(full, 'utf8'));
        const res = validateTheme(parsed);
        if (file !== `${parsed.id}.json`) {
          failures.push(`${rel}: filename must match "${parsed.id}.json"`);
        } else if (!res.ok) {
          failures.push(`${rel}: ${res.errors.join('; ')}`);
        } else {
          checked.push({ kind: 'theme', path: rel, id: parsed.id });
        }
      } catch (err) {
        failures.push(`${rel}: invalid JSON (${err instanceof Error ? err.message : String(err)})`);
      }
    }
  }

  const skillsDir = join(extDir, 'skills');
  if (existsSync(skillsDir)) {
    for (const entry of readdirSync(skillsDir, { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const full = join(skillsDir, entry.name, 'SKILL.md');
      const rel = relative(extDir, full);
      if (!existsSync(full)) {
        failures.push(`skills/${entry.name}: missing SKILL.md`);
        continue;
      }
      const res = validateSkillMarkdown(readFileSync(full, 'utf8'));
      if (!res.ok) {
        failures.push(`${rel}: ${res.errors.join('; ')}`);
      } else if (res.parsed.frontmatter.name !== entry.name) {
        failures.push(`${rel}: frontmatter name "${res.parsed.frontmatter.name}" must match folder "${entry.name}"`);
      } else {
        checked.push({ kind: 'skill', path: rel, id: entry.name });
      }
    }
  }

  const playbooksDir = join(extDir, 'banzai-playbooks');
  if (existsSync(playbooksDir)) {
    for (const file of readdirSync(playbooksDir).filter((f) => f.endsWith('.json')).sort()) {
      const full = join(playbooksDir, file);
      const rel = relative(extDir, full);
      try {
        const parsed = JSON.parse(readFileSync(full, 'utf8'));
        const res = validateBanzaiPlaybook(parsed);
        if (file !== `${parsed.id}.json`) {
          failures.push(`${rel}: filename must match "${parsed.id}.json"`);
        } else if (!res.ok) {
          failures.push(`${rel}: ${res.errors.join('; ')}`);
        } else {
          checked.push({ kind: 'banzai-playbook', path: rel, id: parsed.id });
        }
      } catch (err) {
        failures.push(`${rel}: invalid JSON (${err instanceof Error ? err.message : String(err)})`);
      }
    }
  }

  return { ok: failures.length === 0 && checked.length >= 3, checked, failures };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const targetDir = process.argv[2] ? resolve(process.argv[2]) : dirname(fileURLToPath(import.meta.url));
  const summary = validateExtensionsDir(targetDir);
  if (!summary.ok) {
    console.error('Extension validation failed:');
    for (const msg of summary.failures) console.error(`  - ${msg}`);
    process.exit(1);
  }
  console.log(
    `[EXTENSIONS OK] Verified ${summary.checked.length} community extensions: ` +
      summary.checked.map((c) => `${c.kind}:${c.id}`).join(', '),
  );
}
