/**
 * SkimpCode Community Extension Catalog, Accessibility Auditor, & Banzai Safety Matrix.
 *
 * Provides strictly typed inspection utilities for tooling, theme previews, and CI checks
 * over community Themes, Agent Skills, and Banzai 4-Agent Playbooks.
 *
 * Licensed under Apache-2.0.
 */
import {
  contrastRatio,
  validateBanzaiPlaybook,
  validateSkillMarkdown,
  validateTheme,
  type BanzaiAgentSlot,
  type BanzaiConfirmAction,
  type BanzaiPlaybookExtension,
  type ParsedSkillExtension,
  type SkimpCodeThemeExtension,
} from './schema.js';

export type WcagGrade = 'AAA' | 'AA' | 'AA-Large' | 'FAIL';

export interface ContrastPairAudit {
  readonly pair: string;
  readonly foreground: string;
  readonly background: string;
  readonly ratio: number;
  readonly grade: WcagGrade;
}

export interface ThemeAccessibilityReport {
  readonly themeId: string;
  readonly mode: 'dark' | 'light';
  readonly passesMinimumGate: boolean;
  readonly pairs: readonly ContrastPairAudit[];
}

export interface BanzaiSafetyMatrixRow {
  readonly slot: BanzaiAgentSlot;
  readonly role: string;
  readonly fencedApp: string;
  readonly maxSteps: number;
  readonly requiresConfirmFor: readonly BanzaiConfirmAction[];
  readonly boardSectionId: string;
}

export interface BanzaiPlaybookAuditReport {
  readonly playbookId: string;
  readonly voiceTrigger: string;
  readonly totalMaxSteps: number;
  readonly distinctAppsFenced: number;
  readonly rows: readonly BanzaiSafetyMatrixRow[];
}

export interface CommunityCatalogIndex {
  readonly generatedAt: string;
  readonly themes: readonly {
    readonly id: string;
    readonly name: string;
    readonly mode: 'dark' | 'light';
    readonly author: string;
    readonly accessibility: ThemeAccessibilityReport;
  }[];
  readonly skills: readonly {
    readonly name: string;
    readonly description: string;
    readonly version: string;
    readonly tags: readonly string[];
  }[];
  readonly playbooks: readonly {
    readonly id: string;
    readonly name: string;
    readonly author: string;
    readonly safety: BanzaiPlaybookAuditReport;
  }[];
}

export function classifyWcagGrade(ratio: number): WcagGrade {
  if (ratio >= 7.0) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3.0) return 'AA-Large';
  return 'FAIL';
}

export function auditThemeAccessibility(theme: SkimpCodeThemeExtension): ThemeAccessibilityReport {
  const { palette } = theme;
  const specifications: readonly [string, string, string][] = [
    ['text on canvas', palette.text, palette.canvas],
    ['text on rail', palette.text, palette.rail],
    ['text on chrome', palette.text, palette.chrome],
    ['muted on canvas', palette.muted, palette.canvas],
    ['muted on chrome', palette.muted, palette.chrome],
    ['dim on canvas', palette.dim, palette.canvas],
    ['accent on canvas', palette.accent, palette.canvas],
  ];

  const pairs: ContrastPairAudit[] = specifications.map(([pair, fg, bg]) => {
    const ratio = Number(contrastRatio(fg, bg).toFixed(2));
    return {
      pair,
      foreground: fg,
      background: bg,
      ratio,
      grade: classifyWcagGrade(ratio),
    };
  });

  const textCanvas = pairs.find((p) => p.pair === 'text on canvas');
  const mutedCanvas = pairs.find((p) => p.pair === 'muted on canvas');
  const passesMinimumGate =
    (textCanvas?.ratio ?? 0) >= 4.5 &&
    (mutedCanvas?.ratio ?? 0) >= 3.0;

  return {
    themeId: theme.id,
    mode: theme.mode,
    passesMinimumGate,
    pairs,
  };
}

export function auditBanzaiPlaybookSafety(playbook: BanzaiPlaybookExtension): BanzaiPlaybookAuditReport {
  const rows: BanzaiSafetyMatrixRow[] = [...playbook.agents]
    .sort((a, b) => a.slot - b.slot)
    .map((agent) => ({
      slot: agent.slot,
      role: agent.role,
      fencedApp: agent.fencedApp,
      maxSteps: agent.maxSteps,
      requiresConfirmFor: [...agent.confirmBefore],
      boardSectionId: agent.boardSection.sectionId,
    }));

  const totalMaxSteps = rows.reduce((acc, r) => acc + r.maxSteps, 0);
  const distinctAppsFenced = new Set(rows.map((r) => r.fencedApp.toLowerCase())).size;

  return {
    playbookId: playbook.id,
    voiceTrigger: playbook.voiceTrigger,
    totalMaxSteps,
    distinctAppsFenced,
    rows,
  };
}

export function buildCommunityCatalogIndex(inputs: {
  readonly rawThemes: readonly unknown[];
  readonly rawSkillsMarkdown: readonly string[];
  readonly rawPlaybooks: readonly unknown[];
  readonly generatedAt?: string;
}): CommunityCatalogIndex {
  const themes: SkimpCodeThemeExtension[] = [];
  for (const raw of inputs.rawThemes) {
    const res = validateTheme(raw);
    if (!res.ok || !res.parsed) {
      throw new Error(`Invalid theme in catalog build: ${res.errors.join('; ')}`);
    }
    themes.push(res.parsed);
  }

  const skills: ParsedSkillExtension[] = [];
  for (const md of inputs.rawSkillsMarkdown) {
    const res = validateSkillMarkdown(md);
    if (!res.ok || !res.parsed) {
      throw new Error(`Invalid skill in catalog build: ${res.errors.join('; ')}`);
    }
    skills.push(res.parsed);
  }

  const playbooks: BanzaiPlaybookExtension[] = [];
  for (const raw of inputs.rawPlaybooks) {
    const res = validateBanzaiPlaybook(raw);
    if (!res.ok || !res.parsed) {
      throw new Error(`Invalid Banzai playbook in catalog build: ${res.errors.join('; ')}`);
    }
    playbooks.push(res.parsed);
  }

  return {
    generatedAt: inputs.generatedAt ?? new Date().toISOString(),
    themes: themes.map((t) => ({
      id: t.id,
      name: t.name,
      mode: t.mode,
      author: t.author,
      accessibility: auditThemeAccessibility(t),
    })),
    skills: skills.map((s) => ({
      name: s.frontmatter.name,
      description: s.frontmatter.description,
      version: s.frontmatter.version,
      tags: [...s.frontmatter.tags],
    })),
    playbooks: playbooks.map((p) => ({
      id: p.id,
      name: p.name,
      author: p.author,
      safety: auditBanzaiPlaybookSafety(p),
    })),
  };
}
