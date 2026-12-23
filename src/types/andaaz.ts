export type AppView = 'landing' | 'upload' | 'processing' | 'recipe' | 'timeline';

export type LanguageCode = 'hi-IN' | 'en-US';

export type QuantityLabel = 'measured' | 'estimated' | 'unknown';

export type VisionProvenance = 'sample_demo' | 'visual_observation' | 'no_vision_service';

export type ProcessingStageId = 'uploading' | 'transcribing' | 'matching' | 'writing';

export type StageStatus = 'pending' | 'active' | 'done' | 'error';

export interface BackendConfig {
  backendConfigured: boolean;
  maxUploadBytes: number;
  acceptedContentTypes: string[];
  supportedLanguages: Array<{code: LanguageCode; label: string}>;
}

export interface RecipeIngredient {
  id: string;
  name: string;
  hindiName?: string;
  quantityDisplay: string;
  quantityLabel: QuantityLabel;
  originalPhrase?: string;
  note?: string;
}

export interface RecipeStep {
  id: string;
  stepNumber: number;
  title: string;
  startSec: number;
  endSec: number;
  originalQuoteHindi: string;
  transliteration?: string;
  plainInstruction: string;
  visualCue: string;
  visualProvenance: VisionProvenance;
  sensoryCue?: string;
  quantityLabel: QuantityLabel;
  uncertaintyNote?: string;
  imageUrl?: string;
}

export interface TimelineSegment {
  id: string;
  stepNumber: number;
  startSec: number;
  endSec: number;
  speakerLabel: string;
  originalQuoteHindi: string;
  transliteration?: string;
  englishSummary: string;
  visualObservation: string;
  visualProvenance: VisionProvenance;
  quantityLabel: QuantityLabel;
  hasUncertainty: boolean;
  cueTag: 'speech' | 'visual' | 'uncertainty';
  evidenceNote: string;
}

export interface UncertaintyNote {
  id: string;
  topic: string;
  originalPhrase: string;
  explanation: string;
  timestampSec: number;
}

export interface AndaazRecipe {
  id: string;
  title: string;
  subtitle: string;
  sourceLabel: string;
  isDemo: boolean;
  languageCode: LanguageCode;
  durationSec: number;
  servingsNote: string;
  visionServiceRan: boolean;
  heroImageUrl?: string;
  detailImageUrl?: string;
  storyNote: string;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  timeline: TimelineSegment[];
  dadisTips: string[];
  uncertainties: UncertaintyNote[];
  rawTranscript?: string;
}

export interface UploadUrlResponse {
  upload_url: string;
  s3_key: string;
  [key: string]: unknown;
}

export interface TranscriptionStartResponse {
  job_name: string;
  status?: string;
  [key: string]: unknown;
}

export interface TranscriptionPollResponse {
  job_name?: string;
  status?: string;
  transcript?: string;
  transcript_text?: string;
  segments?: Array<{
    start_time?: number | string;
    end_time?: number | string;
    text?: string;
    speaker_label?: string;
  }>;
  results?: {
    transcripts?: Array<{transcript?: string}>;
  };
  error?: string;
  failure_reason?: string;
  [key: string]: unknown;
}

export interface ProcessingState {
  stage: ProcessingStageId;
  stageStatuses: Record<ProcessingStageId, StageStatus>;
  uploadProgress: number;
  statusMessage: string;
  jobName?: string;
  s3Key?: string;
  error?: string;
  isDemoWalkthrough: boolean;
  startedAt: number;
}
