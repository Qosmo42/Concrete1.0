import type {
  AndaazRecipe,
  LanguageCode,
  QuantityLabel,
  RecipeIngredient,
  RecipeStep,
  TimelineSegment,
  TranscriptionPollResponse,
  UncertaintyNote,
  VisionProvenance,
} from '../types/andaaz';

export const DEFAULT_MAX_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB

export function formatTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface VideoValidationResult {
  valid: boolean;
  error?: string;
}

export function validateVideoFile(
  file: {name: string; type: string; size: number} | null,
  maxBytes: number = DEFAULT_MAX_UPLOAD_BYTES,
): VideoValidationResult {
  if (!file) {
    return {valid: false, error: 'Please choose an MP4 cooking video before continuing.'};
  }
  const hasMp4Extension = file.name.trim().toLowerCase().endsWith('.mp4');
  const isMp4Mime = file.type === 'video/mp4' || file.type === '';
  if (!hasMp4Extension || !isMp4Mime) {
    return {
      valid: false,
      error: 'Only MP4 video files (.mp4, video/mp4) are accepted right now.',
    };
  }
  if (file.size <= 0) {
    return {valid: false, error: 'The selected file appears to be empty.'};
  }
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `This video is ${formatFileSize(file.size)}, which exceeds the ${formatFileSize(maxBytes)} limit.`,
    };
  }
  return {valid: true};
}

export function validateUploadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function inferQuantityLabelFromText(raw: unknown): QuantityLabel {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'unknown';
  if (
    s.includes('unknown') ||
    s.includes('unspecified') ||
    s.includes('not stated') ||
    s.includes('not measured') ||
    s.includes('andaaz') ||
    s.includes('to taste') ||
    s.includes('swad') ||
    s.includes('thoda') ||
    s.includes('pinch') ||
    s.includes('chutki') ||
    s.includes('as needed')
  ) {
    return s.includes('approx') || s.includes('est') ? 'estimated' : 'unknown';
  }
  if (
    s.includes('measured') ||
    s.includes('exact') ||
    s.includes('confirmed') ||
    /^\d+(\.\d+)?\s*(g|gm|grams|kg|ml|l|cup|cups|tbsp|tsp|tablespoon|teaspoon|katori|bowl)\b/.test(s)
  ) {
    return 'measured';
  }
  if (
    s.includes('est') ||
    s.includes('approx') ||
    s.includes('about') ||
    s.includes('roughly') ||
    s.includes('around') ||
    s.includes('~')
  ) {
    return 'estimated';
  }
  return 'unknown';
}

export function extractTranscriptText(payload: TranscriptionPollResponse): string {
  if (typeof payload.transcript === 'string' && payload.transcript.trim()) {
    return payload.transcript.trim();
  }
  if (typeof payload.transcript_text === 'string' && payload.transcript_text.trim()) {
    return payload.transcript_text.trim();
  }
  const nested = payload.results?.transcripts?.[0]?.transcript;
  if (typeof nested === 'string' && nested.trim()) {
    return nested.trim();
  }
  if (Array.isArray(payload.segments) && payload.segments.length > 0) {
    return payload.segments
      .map((seg) => (typeof seg.text === 'string' ? seg.text.trim() : ''))
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

export function normalizeTranscriptionStatus(status: unknown): 'in_progress' | 'completed' | 'failed' {
  const s = String(status || '').trim().toUpperCase();
  if (s === 'COMPLETED' || s === 'COMPLETE' || s === 'DONE' || s === 'SUCCEEDED' || s === 'SUCCESS') {
    return 'completed';
  }
  if (s === 'FAILED' || s === 'ERROR' || s === 'CANCELLED' || s === 'CANCELED') {
    return 'failed';
  }
  return 'in_progress';
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function normalizeGeneratedRecipe(
  rawResponse: unknown,
  fallbackMeta: {
    title: string;
    languageCode: LanguageCode;
    transcript: string;
    visualObservations: unknown[];
    durationSec?: number;
  },
): AndaazRecipe {
  const root =
    typeof rawResponse === 'object' && rawResponse !== null
      ? (rawResponse as Record<string, unknown>)
      : {};
  const recipeObj =
    typeof root.recipe === 'object' && root.recipe !== null
      ? (root.recipe as Record<string, unknown>)
      : root;

  const visionServiceRan = Array.isArray(fallbackMeta.visualObservations) && fallbackMeta.visualObservations.length > 0;
  const provenance: VisionProvenance = visionServiceRan ? 'visual_observation' : 'no_vision_service';

  const rawIngredients = Array.isArray(recipeObj.ingredients) ? recipeObj.ingredients : [];
  const ingredients: RecipeIngredient[] = rawIngredients.map((item, idx) => {
    if (typeof item === 'string') {
      return {
        id: `ing-${idx + 1}`,
        name: item,
        quantityDisplay: 'Not specified',
        quantityLabel: inferQuantityLabelFromText(item),
      };
    }
    const obj = typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : {};
    const name = asString(obj.name || obj.ingredient || obj.item, `Ingredient ${idx + 1}`);
    const qty = asString(
      obj.quantity_display || obj.quantity || obj.amount || obj.measurement,
      'Not specified — adjust to taste',
    );
    const labelRaw = asString(obj.quantity_label || obj.certainty || obj.confidence_label).toLowerCase();
    const quantityLabel: QuantityLabel =
      labelRaw === 'measured' || labelRaw === 'estimated' || labelRaw === 'unknown'
        ? labelRaw
        : inferQuantityLabelFromText(`${qty} ${asString(obj.original_phrase)}`);
    return {
      id: `ing-${idx + 1}`,
      name,
      hindiName: asString(obj.hindi_name) || undefined,
      quantityDisplay: qty,
      quantityLabel,
      originalPhrase: asString(obj.original_phrase || obj.source_quote) || undefined,
      note: asString(obj.note || obj.uncertainty_note) || undefined,
    };
  });

  const rawSteps = Array.isArray(recipeObj.steps || recipeObj.instructions)
    ? ((recipeObj.steps || recipeObj.instructions) as unknown[])
    : [];
  const steps: RecipeStep[] = rawSteps.map((item, idx) => {
    if (typeof item === 'string') {
      return {
        id: `step-${idx + 1}`,
        stepNumber: idx + 1,
        title: `Step ${idx + 1}`,
        startSec: idx * 30,
        endSec: idx * 30 + 30,
        originalQuoteHindi: '',
        plainInstruction: item,
        visualCue: visionServiceRan
          ? 'Aligned with supplied visual observations.'
          : 'No visual observation service ran for this upload. Follow the spoken cue and your own eyes at the stove.',
        visualProvenance: provenance,
        quantityLabel: inferQuantityLabelFromText(item),
      };
    }
    const obj = typeof item === 'object' && item !== null ? (item as Record<string, unknown>) : {};
    const startSec = asNumber(obj.start_sec ?? obj.start_time ?? obj.timestamp_sec, idx * 30);
    const endSec = asNumber(obj.end_sec ?? obj.end_time, startSec + 30);
    const visualCue = asString(obj.visual_cue || obj.visual_observation);
    const hasStepVisual = Boolean(visualCue) && visionServiceRan;
    const labelRaw = asString(obj.quantity_label || obj.certainty).toLowerCase();
    const quantityLabel: QuantityLabel =
      labelRaw === 'measured' || labelRaw === 'estimated' || labelRaw === 'unknown'
        ? labelRaw
        : inferQuantityLabelFromText(asString(obj.plain_instruction || obj.instruction || obj.text));

    return {
      id: `step-${idx + 1}`,
      stepNumber: asNumber(obj.step_number, idx + 1) || idx + 1,
      title: asString(obj.title || obj.heading, `Step ${idx + 1}`),
      startSec,
      endSec: endSec >= startSec ? endSec : startSec + 20,
      originalQuoteHindi: asString(obj.original_quote_hindi || obj.original_quote || obj.quote),
      transliteration: asString(obj.transliteration) || undefined,
      plainInstruction: asString(
        obj.plain_instruction || obj.instruction || obj.description || obj.text,
        'Review transcript segment for this step.',
      ),
      visualCue: hasStepVisual
        ? visualCue
        : 'No vision service ran on this video — relying on spoken cues only.',
      visualProvenance: hasStepVisual ? 'visual_observation' : 'no_vision_service',
      sensoryCue: asString(obj.sensory_cue) || undefined,
      quantityLabel,
      uncertaintyNote: asString(obj.uncertainty_note || obj.uncertainty) || undefined,
    };
  });

  const timeline: TimelineSegment[] = steps.map((step) => ({
    id: `seg-${step.stepNumber}`,
    stepNumber: step.stepNumber,
    startSec: step.startSec,
    endSec: step.endSec,
    speakerLabel: 'Speaker',
    originalQuoteHindi: step.originalQuoteHindi,
    transliteration: step.transliteration,
    englishSummary: step.plainInstruction,
    visualObservation: step.visualCue,
    visualProvenance: step.visualProvenance,
    quantityLabel: step.quantityLabel,
    hasUncertainty: step.quantityLabel !== 'measured' || Boolean(step.uncertaintyNote),
    cueTag:
      step.quantityLabel === 'unknown'
        ? 'uncertainty'
        : step.visualProvenance === 'visual_observation'
          ? 'visual'
          : 'speech',
    evidenceNote:
      step.visualProvenance === 'visual_observation'
        ? 'From backend visual observations'
        : 'Transcript only · No vision service ran',
  }));

  const rawTips = Array.isArray(recipeObj.tips || recipeObj.dadis_tips)
    ? ((recipeObj.tips || recipeObj.dadis_tips) as unknown[])
    : [];
  const dadisTips = rawTips.map((t) => asString(t)).filter(Boolean);

  const rawUncertainties = Array.isArray(recipeObj.uncertainties || recipeObj.uncertainty_notes)
    ? ((recipeObj.uncertainties || recipeObj.uncertainty_notes) as unknown[])
    : [];
  const uncertainties: UncertaintyNote[] = rawUncertainties.map((u, idx) => {
    if (typeof u === 'string') {
      return {
        id: `unc-${idx + 1}`,
        topic: 'Approximate cue',
        originalPhrase: '',
        explanation: u,
        timestampSec: 0,
      };
    }
    const obj = typeof u === 'object' && u !== null ? (u as Record<string, unknown>) : {};
    return {
      id: `unc-${idx + 1}`,
      topic: asString(obj.topic || obj.ingredient, 'Unspecified cue'),
      originalPhrase: asString(obj.original_phrase || obj.phrase),
      explanation: asString(obj.explanation || obj.note || obj.reason, 'Exact quantity was not stated.'),
      timestampSec: asNumber(obj.timestamp_sec, 0),
    };
  });

  const maxStepEnd = steps.reduce((acc, s) => Math.max(acc, s.endSec), 0);

  return {
    id: `recipe-${Date.now()}`,
    title: asString(recipeObj.title, fallbackMeta.title),
    subtitle: asString(
      recipeObj.subtitle || recipeObj.summary,
      'Generated from your uploaded cooking video transcript.',
    ),
    sourceLabel: visionServiceRan
      ? 'Live backend · Transcript + visual observations'
      : 'Live backend · Transcript only (no vision service ran)',
    isDemo: false,
    languageCode: fallbackMeta.languageCode,
    durationSec: asNumber(recipeObj.duration_sec, fallbackMeta.durationSec || maxStepEnd),
    servingsNote: asString(recipeObj.servings || recipeObj.yield, 'Yield not specified in video'),
    visionServiceRan,
    storyNote: asString(
      recipeObj.story_note || recipeObj.notes,
      'Quantities marked Unknown or Estimated were preserved verbatim from the speech instead of guessing exact measurements.',
    ),
    ingredients,
    steps,
    timeline,
    dadisTips,
    uncertainties,
    rawTranscript: fallbackMeta.transcript,
  };
}

export type TimelineFilter = 'all' | 'speech' | 'visual' | 'uncertainty';

export function filterTimelineSegments(
  segments: TimelineSegment[],
  filter: TimelineFilter,
): TimelineSegment[] {
  if (filter === 'all') return segments;
  if (filter === 'speech') return segments.filter((s) => Boolean(s.originalQuoteHindi || s.englishSummary));
  if (filter === 'visual') return segments.filter((s) => s.visualProvenance !== 'no_vision_service');
  return segments.filter((s) => s.hasUncertainty || s.quantityLabel !== 'measured');
}

export function countByQuantityLabel(ingredients: RecipeIngredient[]): Record<QuantityLabel, number> {
  return ingredients.reduce<Record<QuantityLabel, number>>(
    (acc, ing) => {
      acc[ing.quantityLabel] += 1;
      return acc;
    },
    {measured: 0, estimated: 0, unknown: 0},
  );
}

export function buildRecipeMarkdown(recipe: AndaazRecipe): string {
  const lines: string[] = [
    `# ${recipe.title}`,
    recipe.subtitle,
    '',
    recipe.isDemo
      ? '> Demo Mode: Illustrative sample recipe. Not generated by live AWS/Strands analysis.'
      : `> Source: ${recipe.sourceLabel}`,
    '',
    '## Ingredients',
    ...recipe.ingredients.map(
      (i) =>
        `- ${i.name}: ${i.quantityDisplay} [${i.quantityLabel.toUpperCase()}]${
          i.originalPhrase ? ` ("${i.originalPhrase}")` : ''
        }`,
    ),
    '',
    '## Steps',
    ...recipe.steps.flatMap((s) => [
      `### ${s.stepNumber}. ${s.title} (${formatTimestamp(s.startSec)} – ${formatTimestamp(s.endSec)})`,
      s.originalQuoteHindi ? `> Hindi quote: "${s.originalQuoteHindi}"` : '',
      s.plainInstruction,
      `Visual cue (${s.visualProvenance === 'no_vision_service' ? 'No vision service ran' : s.visualProvenance === 'sample_demo' ? 'Sample demonstration note' : 'Observed'}): ${s.visualCue}`,
      '',
    ]),
  ];

  if (recipe.dadisTips.length > 0) {
    lines.push('## Dadi’s Tips', ...recipe.dadisTips.map((t) => `- ${t}`), '');
  }

  return lines.filter((line) => line !== undefined).join('\n');
}
