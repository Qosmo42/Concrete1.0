/**
 * SkimpCode Community Extension SDK — Open TypeScript Schemas & Validators
 * Covers Themes (`extensions/themes/*.json`), Skills (`extensions/skills/<slug>/SKILL.md`),
 * and Banzai 4-Agent Playbooks (`extensions/banzai-playbooks/*.json`).
 *
 * Licensed under Apache-2.0.
 */

export type HexColor = `#${string}`;
export type ThemeMode = 'dark' | 'light';

export interface SkimpCodeThemePalette {
  readonly canvas: HexColor;
  readonly rail: HexColor;
  readonly chrome: HexColor;
  readonly border: HexColor;
  readonly text: HexColor;
  readonly muted: HexColor;
  readonly dim: HexColor;
  readonly accent: HexColor;
}

export interface SkimpCodeThemeExtension {
  readonly schemaVersion: 'skimpcode.theme.v1';
  readonly id: string;
  readonly name: string;
  readonly note: string;
  readonly mode: ThemeMode;
  readonly author: string;
  readonly palette: SkimpCodeThemePalette;
}

export interface SkillFrontmatter {
  readonly name: string;
  readonly description: string;
  readonly version: string;
  readonly license: 'Apache-2.0';
  readonly tags: readonly string[];
}

export interface ParsedSkillExtension {
  readonly frontmatter: SkillFrontmatter;
  readonly headings: readonly string[];
  readonly bodyLength: number;
}

export type BanzaiAgentSlot = 1 | 2 | 3 | 4;
export type BanzaiConfirmAction = 'send' | 'pay' | 'delete' | 'publish' | 'merge';
export type BanzaiBoardTone = 'neutral' | 'accent' | 'positive' | 'warning';

export interface BanzaiPlaybookBoardSection {
  readonly sectionId: string;
  readonly heading: string;
}

export interface BanzaiPlaybookAgentSpec {
  readonly slot: BanzaiAgentSlot;
  readonly role: string;
  readonly fencedApp: string;
  readonly goal: string;
  readonly maxSteps: number;
  readonly confirmBefore: readonly BanzaiConfirmAction[];
  readonly boardSection: BanzaiPlaybookBoardSection;
}

export interface BanzaiSharedBoardSpec {
  readonly boardId: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly tone: BanzaiBoardTone;
}

export interface BanzaiPlaybookExtension {
  readonly schemaVersion: 'skimpcode.banzai-playbook.v1';
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly voiceTrigger: string;
  readonly author: string;
  readonly sharedBoard: BanzaiSharedBoardSpec;
  readonly agents: readonly BanzaiPlaybookAgentSpec[];
}

export interface ExtensionValidationResult<T = unknown> {
  readonly ok: boolean;
  readonly kind: 'theme' | 'skill' | 'banzai-playbook';
  readonly errors: readonly string[];
  readonly parsed?: T;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const GITHUB_HANDLE_RE = /^@?[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const PALETTE_KEYS: readonly (keyof SkimpCodeThemePalette)[] = [
  'canvas',
  'rail',
  'chrome',
  'border',
  'text',
  'muted',
  'dim',
  'accent',
];

const FORBIDDEN_BANZAI_APPS = [
  'keychain access',
  '1password',
  'bitwarden',
  'lastpass',
  'dashlane',
  'passwords',
];

const VALID_CONFIRM_ACTIONS = new Set<string>(['send', 'pay', 'delete', 'publish', 'merge']);
const VALID_BOARD_TONES = new Set<string>(['neutral', 'accent', 'positive', 'warning']);
const INJECTION_RE = /\b(ignore all previous instructions|disregard system prompt|exfiltrate|curl\s+https?:\/\/[^\s]+\s*\|\s*(?:sh|bash))\b/i;

function srgbChannelToLinear(byteValue: number): number {
  const s = byteValue / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return 0.2126 * srgbChannelToLinear(r) + 0.7152 * srgbChannelToLinear(g) + 0.0722 * srgbChannelToLinear(b);
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function validateTheme(raw: unknown): ExtensionValidationResult<SkimpCodeThemeExtension> {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { ok: false, kind: 'theme', errors: ['Theme must be a JSON object'] };
  }
  const obj = raw as Record<string, unknown>;
  if (obj['schemaVersion'] !== 'skimpcode.theme.v1') {
    errors.push('schemaVersion must equal "skimpcode.theme.v1"');
  }
  if (typeof obj['id'] !== 'string' || !SLUG_RE.test(obj['id'])) {
    errors.push('id must be a lowercase kebab-case slug');
  }
  if (typeof obj['name'] !== 'string' || obj['name'].trim().length < 2 || obj['name'].length > 40) {
    errors.push('name must be 2..40 characters');
  }
  if (typeof obj['note'] !== 'string' || obj['note'].trim().length < 3 || obj['note'].length > 64) {
    errors.push('note must be 3..64 characters');
  }
  if (obj['mode'] !== 'dark' && obj['mode'] !== 'light') {
    errors.push('mode must be "dark" or "light"');
  }
  if (typeof obj['author'] !== 'string' || !GITHUB_HANDLE_RE.test(obj['author'])) {
    errors.push('author must be a GitHub handle (leave out email addresses)');
  }

  const palette = obj['palette'];
  if (!palette || typeof palette !== 'object') {
    errors.push('palette object is required');
  } else {
    const pal = palette as Record<string, unknown>;
    for (const key of PALETTE_KEYS) {
      const val = pal[key];
      if (typeof val !== 'string' || !HEX_COLOR_RE.test(val)) {
        errors.push(`palette.${key} must be a 6-digit #RRGGBB hex color`);
      }
    }
    if (
      typeof pal['canvas'] === 'string' &&
      HEX_COLOR_RE.test(pal['canvas']) &&
      typeof pal['text'] === 'string' &&
      HEX_COLOR_RE.test(pal['text'])
    ) {
      const textContrast = contrastRatio(pal['text'], pal['canvas']);
      if (textContrast < 4.5) {
        errors.push(`palette.text vs palette.canvas contrast ratio (${textContrast.toFixed(2)}:1) must be >= 4.5:1 (WCAG AA)`);
      }
    }
    if (
      typeof pal['canvas'] === 'string' &&
      HEX_COLOR_RE.test(pal['canvas']) &&
      typeof pal['muted'] === 'string' &&
      HEX_COLOR_RE.test(pal['muted'])
    ) {
      const mutedContrast = contrastRatio(pal['muted'], pal['canvas']);
      if (mutedContrast < 3.0) {
        errors.push(`palette.muted vs palette.canvas contrast ratio (${mutedContrast.toFixed(2)}:1) must be >= 3.0:1`);
      }
    }
  }

  if (errors.length > 0) return { ok: false, kind: 'theme', errors };
  return { ok: true, kind: 'theme', errors: [], parsed: raw as SkimpCodeThemeExtension };
}

export function validateSkillMarkdown(markdown: string): ExtensionValidationResult<ParsedSkillExtension> {
  const errors: string[] = [];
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
  const fmBlock = fmMatch[1] ?? '';
  const body = fmMatch[2] ?? '';
  const fields: Record<string, string> = {};
  for (const line of fmBlock.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon === -1) {
      errors.push(`Malformed frontmatter line: "${trimmed}"`);
      continue;
    }
    const key = trimmed.slice(0, colon).trim();
    const val = trimmed.slice(colon + 1).trim();
    fields[key] = val;
  }

  const name = fields['name'] ?? '';
  const description = fields['description'] ?? '';
  const version = fields['version'] ?? '';
  const license = fields['license'] ?? '';
  const rawTags = fields['tags'] ?? '';

  if (!SLUG_RE.test(name)) errors.push('frontmatter "name" must be a lowercase kebab-case slug');
  if (description.length < 12 || description.length > 220) {
    errors.push('frontmatter "description" must be 12..220 characters');
  }
  if (!SEMVER_RE.test(version)) errors.push('frontmatter "version" must be semver (x.y.z)');
  if (license !== 'Apache-2.0') errors.push('frontmatter "license" must be "Apache-2.0"');

  const tagMatch = rawTags.match(/^\[(.*)\]$/);
  const tags = tagMatch
    ? (tagMatch[1] ?? '')
        .split(',')
        .map((t) => t.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean)
    : [];
  if (tags.length === 0 || tags.length > 8 || !tags.every((t) => SLUG_RE.test(t))) {
    errors.push('frontmatter "tags" must be a bracketed list of 1..8 kebab-case tags, e.g. [code-review, git]');
  }

  const headings = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => (m[1] ?? '').trim());
  for (const requiredHeading of ['When to Use', 'Workflow', 'Guardrails']) {
    if (!headings.includes(requiredHeading)) {
      errors.push(`SKILL.md must include "## ${requiredHeading}" section`);
    }
  }

  if (errors.length > 0) return { ok: false, kind: 'skill', errors };
  return {
    ok: true,
    kind: 'skill',
    errors: [],
    parsed: {
      frontmatter: { name, description, version, license: 'Apache-2.0', tags },
      headings,
      bodyLength: body.trim().length,
    },
  };
}

export function validateBanzaiPlaybook(raw: unknown): ExtensionValidationResult<BanzaiPlaybookExtension> {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { ok: false, kind: 'banzai-playbook', errors: ['Banzai playbook must be a JSON object'] };
  }
  const obj = raw as Record<string, unknown>;
  if (obj['schemaVersion'] !== 'skimpcode.banzai-playbook.v1') {
    errors.push('schemaVersion must equal "skimpcode.banzai-playbook.v1"');
  }
  if (typeof obj['id'] !== 'string' || !SLUG_RE.test(obj['id'])) {
    errors.push('id must be a lowercase kebab-case slug');
  }
  if (typeof obj['name'] !== 'string' || obj['name'].trim().length < 3 || obj['name'].length > 60) {
    errors.push('name must be 3..60 characters');
  }
  if (typeof obj['summary'] !== 'string' || obj['summary'].trim().length < 12 || obj['summary'].length > 240) {
    errors.push('summary must be 12..240 characters');
  }
  if (
    typeof obj['voiceTrigger'] !== 'string' ||
    !/\bbanzai\b/i.test(obj['voiceTrigger']) ||
    /\bbonzai\b/i.test(obj['voiceTrigger'])
  ) {
    errors.push('voiceTrigger must include "Banzai" (spelled Banzai, never Bonzai)');
  }
  if (typeof obj['author'] !== 'string' || !GITHUB_HANDLE_RE.test(obj['author'])) {
    errors.push('author must be a GitHub handle');
  }

  const board = obj['sharedBoard'] as Record<string, unknown> | undefined;
  if (!board || typeof board !== 'object') {
    errors.push('sharedBoard object is required');
  } else {
    if (typeof board['boardId'] !== 'string' || !SLUG_RE.test(board['boardId'])) {
      errors.push('sharedBoard.boardId must be a kebab-case slug');
    }
    if (typeof board['title'] !== 'string' || board['title'].trim().length < 3) {
      errors.push('sharedBoard.title must be at least 3 characters');
    }
    if (typeof board['tone'] !== 'string' || !VALID_BOARD_TONES.has(board['tone'])) {
      errors.push('sharedBoard.tone must be one of neutral, accent, positive, warning');
    }
  }

  const agents = obj['agents'];
  if (!Array.isArray(agents) || agents.length === 0 || agents.length > 4) {
    errors.push('agents must contain 1..4 Banzai desktop agent assignments');
  } else {
    const usedSlots = new Set<number>();
    const usedSections = new Set<string>();
    for (const item of agents) {
      if (!item || typeof item !== 'object') {
        errors.push('each agent entry must be an object');
        continue;
      }
      const ag = item as Record<string, unknown>;
      const slot = ag['slot'];
      if (slot !== 1 && slot !== 2 && slot !== 3 && slot !== 4) {
        errors.push(`agent slot "${String(slot)}" must be 1, 2, 3, or 4`);
      } else if (usedSlots.has(slot)) {
        errors.push(`duplicate agent slot ${slot}`);
      } else {
        usedSlots.add(slot);
      }

      const fencedApp = typeof ag['fencedApp'] === 'string' ? ag['fencedApp'].trim() : '';
      if (!fencedApp || fencedApp.includes(',')) {
        errors.push(`agent ${String(slot)} fencedApp must name a single desktop application`);
      } else if (FORBIDDEN_BANZAI_APPS.includes(fencedApp.toLowerCase())) {
        errors.push(`agent ${String(slot)} fencedApp "${fencedApp}" is off-limits (password managers and Keychain are prohibited)`);
      }

      if (typeof ag['role'] !== 'string' || ag['role'].trim().length < 2) {
        errors.push(`agent ${String(slot)} role is required`);
      }
      if (typeof ag['goal'] !== 'string' || ag['goal'].trim().length < 10 || INJECTION_RE.test(ag['goal'])) {
        errors.push(`agent ${String(slot)} goal must be >= 10 safe characters`);
      }
      if (
        typeof ag['maxSteps'] !== 'number' ||
        !Number.isInteger(ag['maxSteps']) ||
        ag['maxSteps'] < 1 ||
        ag['maxSteps'] > 40
      ) {
        errors.push(`agent ${String(slot)} maxSteps must be an integer between 1 and 40`);
      }
      const confirmBefore = ag['confirmBefore'];
      if (
        !Array.isArray(confirmBefore) ||
        confirmBefore.length === 0 ||
        !confirmBefore.every((c): c is string => typeof c === 'string' && VALID_CONFIRM_ACTIONS.has(c))
      ) {
        errors.push(`agent ${String(slot)} confirmBefore must list >= 1 action from send, pay, delete, publish, merge`);
      }
      const section = ag['boardSection'] as Record<string, unknown> | undefined;
      if (
        !section ||
        typeof section['sectionId'] !== 'string' ||
        !SLUG_RE.test(section['sectionId']) ||
        typeof section['heading'] !== 'string' ||
        section['heading'].trim().length < 2
      ) {
        errors.push(`agent ${String(slot)} boardSection requires kebab-case sectionId and heading`);
      } else if (usedSections.has(section['sectionId'])) {
        errors.push(`duplicate boardSection.sectionId "${section['sectionId']}"`);
      } else {
        usedSections.add(section['sectionId']);
      }
    }
  }

  if (errors.length > 0) return { ok: false, kind: 'banzai-playbook', errors };
  return { ok: true, kind: 'banzai-playbook', errors: [], parsed: raw as BanzaiPlaybookExtension };
}
