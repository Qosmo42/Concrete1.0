export type Provenance =
  | 'docker-measured'
  | 'pglite-measured'
  | 'pending-docker-ci';

export type EngineId = 'postgres' | 'mysql';

export interface PlanNode {
  id: string;
  operation: string;
  relation?: string;
  indexName?: string;
  actualTimeMs: number;
  selfTimeMs: number;
  pctOfTotal: number;
  estimatedRows: number;
  actualRows: number;
  buffersHit?: number;
  buffersRead?: number;
  isBottleneck: boolean;
  badges: string[];
  children: PlanNode[];
}

export interface EnginePlanSnapshot {
  engine: EngineId;
  version: string;
  provenance: Provenance;
  executionTimeMs: number;
  planningTimeMs?: number;
  pagesOrRowsSummary: string;
  primaryBottleneck: string;
  rawExplain: string;
  nodes: PlanNode[];
  metrics?: Record<string, string | number>;
}

export interface QueryVariantSnapshot {
  label: string;
  sql: string;
  causalSummary: string;
  postgres: EnginePlanSnapshot;
  mysql: EnginePlanSnapshot;
}

export interface BenchmarkScenario {
  id: string;
  title: string;
  category: string;
  chapterId: string;
  datasetSummary: string;
  before: QueryVariantSnapshot;
  after: QueryVariantSnapshot;
  takeaways: string[];
}

export interface BenchmarkIndexEntry {
  id: string;
  title: string;
  category: string;
  chapterId: string;
  summary: string;
  pgProvenance: Provenance;
  mysqlProvenance: Provenance;
}

export interface BenchmarkIndex {
  generatedAt: string;
  datasetRows: number;
  scenarios: BenchmarkIndexEntry[];
}

export type CalloutTone = 'info' | 'tip' | 'warn' | 'pg' | 'mysql';

export interface CompareTableRow {
  aspect: string;
  postgres: string;
  mysql: string;
}

export type ContentBlock =
  | {
      type: 'paragraph';
      text: string;
    }
  | {
      type: 'callout';
      tone: CalloutTone;
      title: string;
      body: string;
    }
  | {
      type: 'figure';
      figureId: string;
      caption: string;
    }
  | {
      type: 'compareTable';
      title?: string;
      rows: CompareTableRow[];
    }
  | {
      type: 'code';
      language: 'sql' | 'text' | 'json';
      label?: string;
      code: string;
    }
  | {
      type: 'scenarioLink';
      scenarioId: string;
      title: string;
      description: string;
    };

export interface ChapterSection {
  id: string;
  heading: string;
  blocks: ContentBlock[];
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  readingMinutes: number;
  tags: string[];
  sections: ChapterSection[];
}

export interface QuizQuestion {
  id: string;
  chapterId: string;
  engine?: EngineId | 'both';
  prompt: string;
  code?: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
}

export interface GlossaryItem {
  id: string;
  term: string;
  engine: EngineId | 'both';
  category: string;
  summary: string;
  contrast?: string;
  relatedChapterId?: string;
}

export interface SourceItem {
  id: string;
  title: string;
  engine: EngineId | 'both';
  url: string;
  version?: string;
  note: string;
}

export interface LabExecutionResult {
  sql: string;
  executionTimeMs: number;
  planningTimeMs?: number;
  rowCount: number;
  columns: string[];
  sampleRows: Array<Record<string, unknown>>;
  nodes: PlanNode[];
  primaryBottleneck: string;
  pagesOrRowsSummary: string;
  rawExplain: string;
}

export type LabState =
  | { status: 'idle' }
  | { status: 'loading'; stage: string }
  | { status: 'ready'; lastResult?: LabExecutionResult }
  | { status: 'running'; sql: string; lastResult?: LabExecutionResult }
  | { status: 'error'; message: string; recoverable: boolean };
