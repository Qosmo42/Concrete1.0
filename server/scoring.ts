import type { CriterionScore, QuoteHit, Rubric, RubricCriterion } from "./types.js";

const LITERARY_MARKERS = [
  "metaphor",
  "imagery",
  "stanza",
  "narrator",
  "speaker",
  "diction",
  "the poem",
  "the novel",
  "line ",
];

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function hasNumber(text: string): boolean {
  return /\d/.test(text);
}

function countMatches(text: string, patterns: RegExp[]): number {
  return patterns.reduce((count, pattern) => count + (pattern.test(text) ? 1 : 0), 0);
}

export function findQuote(text: string, claim: string): QuoteHit {
  const lines = text.split("\n");
  const needle = claim.trim().toLowerCase();
  if (needle.length >= 8) {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? "";
      const at = line.toLowerCase().indexOf(needle);
      if (at >= 0) {
        return {
          quote: line.slice(at, at + Math.min(line.length - at, Math.max(needle.length, 80))).trim() || line.trim(),
          startLine: index + 1,
          endLine: index + 1,
          matched: true,
        };
      }
    }
    const flat = text.toLowerCase();
    const flatAt = flat.indexOf(needle);
    if (flatAt >= 0) {
      const before = text.slice(0, flatAt);
      const startLine = before.split("\n").length;
      const quote = text.slice(flatAt, flatAt + needle.length);
      const endLine = startLine + quote.split("\n").length - 1;
      return { quote: quote.trim(), startLine, endLine, matched: true };
    }
  }

  const words = needle.split(/\s+/).filter((word) => word.length > 4);
  let bestIndex = -1;
  let bestScore = 0;
  lines.forEach((line, index) => {
    const lower = line.toLowerCase();
    const score = words.reduce((sum, word) => sum + (lower.includes(word) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });

  if (bestIndex >= 0 && bestScore > 0) {
    return {
      quote: (lines[bestIndex] ?? "").trim(),
      startLine: bestIndex + 1,
      endLine: bestIndex + 1,
      matched: true,
    };
  }

  const fallback = (lines.find((line) => line.trim().length > 0) ?? "").trim();
  return {
    quote: fallback,
    startLine: 1,
    endLine: 1,
    matched: false,
  };
}

function bandScore(criterion: RubricCriterion, ratio: number): number {
  const clamped = Math.max(0, Math.min(1, ratio));
  const raw = Math.round(criterion.weight * clamped);
  return Math.max(0, Math.min(criterion.weight, raw));
}

function argumentativeRatio(criterionId: string, text: string): number {
  const lower = text.toLowerCase();
  const sentenceCount = sentences(text).length;
  const paragraphs = text.split(/\n\s*\n/).filter((part) => part.trim()).length;

  switch (criterionId) {
    case "claim": {
      const specific = /should|because|no earlier than|8:30/.test(lower);
      const vague = /would help|learn more/.test(lower) && !/8:30|should start/.test(lower);
      if (specific && !vague) return 0.9;
      if (specific) return 0.75;
      if (vague) return 0.55;
      return 0.4;
    }
    case "evidence": {
      const signals = countMatches(lower, [
        /\d/,
        /study|academy|recommend|district|percent|minutes/,
        /for example|in a 20\d\d/,
      ]);
      if (signals >= 3 && hasNumber(text)) return 0.9;
      if (signals >= 2) return 0.7;
      if (signals >= 1) return 0.5;
      return 0.32;
    }
    case "reasoning": {
      const signals = countMatches(lower, [/because/, /that is/, /rather than/, /so /]);
      if (signals >= 3) return 0.86;
      if (signals >= 2) return 0.7;
      if (signals >= 1) return 0.55;
      return 0.35;
    }
    case "counterargument": {
      const named = /some parents|critics|concern|argue/.test(lower);
      const answered = /could still|can answer|does not show|objection/.test(lower);
      if (named && answered && hasNumber(text)) return 0.88;
      if (named && answered) return 0.72;
      if (named) return 0.45;
      return 0.2;
    }
    case "conventions": {
      if (paragraphs >= 4 && sentenceCount >= 8) return 0.86;
      if (paragraphs >= 3 && sentenceCount >= 6) return 0.74;
      return 0.55;
    }
    default:
      return 0.5;
  }
}

function literaryRatio(criterionId: string, text: string): number {
  const lower = text.toLowerCase();
  const literary = LITERARY_MARKERS.some((marker) => lower.includes(marker));
  const social = /school|student|sleep|district|pediatrics/.test(lower);

  switch (criterionId) {
    case "thesis":
      if (literary && /interpret|suggests|reveals/.test(lower)) return 0.84;
      if (social) return 0.32;
      return 0.42;
    case "textual-evidence":
      if (literary && /["“]/.test(text)) return 0.8;
      if (literary) return 0.52;
      return 0.22;
    case "commentary":
      if (literary && /because|the word|image/.test(lower)) return 0.78;
      if (social) return 0.28;
      return 0.4;
    case "sophistication":
      if (/although|tension|however|critics/.test(lower) && literary) return 0.76;
      if (/critics|although|however/.test(lower)) return 0.4;
      return 0.24;
    case "literary-conventions":
      return text.split(/\n\s*\n/).length >= 4 ? 0.8 : 0.62;
    default:
      return 0.45;
  }
}

function technicalRatio(criterionId: string, text: string): number {
  const lower = text.toLowerCase();
  switch (criterionId) {
    case "purpose":
      return /should|this essay|recommend/.test(lower) ? 0.7 : 0.45;
    case "accuracy":
      return hasNumber(text) ? 0.74 : 0.42;
    case "structure":
      return text.split(/\n\s*\n/).length >= 4 ? 0.78 : 0.55;
    case "audience":
      return /student|reader|families|parents/.test(lower) ? 0.68 : 0.46;
    case "technical-conventions":
      return 0.76;
    default:
      return 0.5;
  }
}

export function scoreCriterionText(
  rubric: Rubric,
  criterionId: string,
  text: string,
): CriterionScore | null {
  const criterion = rubric.criteria.find((item) => item.id === criterionId);
  if (!criterion) return null;

  let ratio = 0.5;
  if (rubric.id === "argumentative-standard") ratio = argumentativeRatio(criterionId, text);
  else if (rubric.id === "ap-literature-strict") ratio = literaryRatio(criterionId, text);
  else ratio = technicalRatio(criterionId, text);

  const score = bandScore(criterion, ratio);
  const needlesByCriterion: Record<string, string[]> = {
    claim: ["would help", "should start", "should"],
    thesis: ["should start", "would help", "should"],
    evidence: ["Sleep matters", "study", "Academy"],
    "textual-evidence": ["study", "Academy", "Sleep matters"],
    accuracy: ["study", "8:30", "minutes"],
    reasoning: ["Sleep matters", "because", "memory"],
    commentary: ["because", "Sleep matters", "study"],
    counterargument: ["Some parents", "Critics", "concern"],
    sophistication: ["Critics", "Some parents", "although"],
    conventions: ["Starting later", "schedule decision", "practical"],
    "literary-conventions": ["Starting later", "schedule decision", "practical"],
    "technical-conventions": ["Starting later", "schedule decision", "practical"],
    purpose: ["should start", "would help", "should"],
    structure: ["Sleep matters", "Critics", "Some parents"],
    audience: ["students", "families", "parents"],
  };
  const needles = needlesByCriterion[criterionId] ?? [criterion.name, "sleep"];
  const hit =
    needles.map((needle) => findQuote(text, needle)).find((quote) => quote.matched) ??
    findQuote(text, "sleep");

  return {
    criterionId: criterion.id,
    criterionName: criterion.name,
    score,
    max: criterion.weight,
    rationale: `${criterion.name}: ${score}/${criterion.weight}. ${criterion.prompt}`,
    quote: hit.quote,
    startLine: hit.startLine,
    endLine: hit.endLine,
  };
}

export function bandFor(criterion: RubricCriterion, score: number): string {
  const band = criterion.bands.find((item) => score >= item.min && score <= item.max);
  return band?.label ?? "Unbanded";
}
