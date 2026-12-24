export const SUPPORTED_LANGUAGES = [
  'Python',
  'Java',
  'C',
  'C++',
  'JavaScript',
  'TypeScript',
  'HTML',
  'CSS',
] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export type FixMode = 'beginner' | 'smart';

export type IssueSeverity = 'Error' | 'Warning' | 'Unverified';

export interface LineExplanation {
  line_number: number;
  code: string;
  explanation: string;
  concept: string;
  analogy: string;
}

export interface CodeIssue {
  title: string;
  line_number: number | null;
  type: string;
  severity: IssueSeverity;
  description: string;
  why_it_happens: string;
  original_code: string;
  suggested_fix: string;
  reason: string;
  humor_note: string;
}

export interface CodeAnalysisResult {
  language: string;
  program_overview: string;
  line_explanations: LineExplanation[];
  issues: CodeIssue[];
  corrected_code: string;
  improvements: string[];
  concepts_used: string[];
  expected_output: string;
  beginner_summary: string;
  execution_note?: string;
}

export interface DebugAnalysisResult {
  language: string;
  is_valid_syntax: boolean;
  summary: string;
  issues: CodeIssue[];
  execution_caveat: string;
  beginner_summary: string;
}

export interface CodeModification {
  title: string;
  line_range: string;
  explanation: string;
}

export interface FixCodeResult {
  language: string;
  mode: FixMode;
  original_code: string;
  corrected_code: string;
  modifications: CodeModification[];
  summary: string;
  logic_preserved_note: string;
}

export interface ConceptLineBreakdown {
  line_number: number;
  code: string;
  explanation: string;
}

export interface ConceptTutorResult {
  topic: string;
  language: string;
  simple_explanation: string;
  analogy: string;
  code_example: string;
  line_by_line: ConceptLineBreakdown[];
  expected_output: string;
  recap: string;
  practice_question: {
    question: string;
    hint: string;
    answer: string;
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  related_lines?: number[];
  timestamp: string;
}

export interface ChatApiResult {
  reply: string;
  related_lines: number[];
}

export interface SavedHistoryEntry {
  id: string;
  language: SupportedLanguage;
  code: string;
  overview: string;
  createdAt: string;
  analysis: CodeAnalysisResult;
}
