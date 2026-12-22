export type SourceType = "github" | "local";

export type FixSeverity = "critical" | "high" | "medium" | "low";

export interface ScannedFile {
  path: string;
  content: string;
  size?: number;
}

export interface CommitSummary {
  sha: string;
  message: string;
  author: string;
  date: string;
}

export interface NormalizedRepoData {
  sourceType: SourceType;
  target: string;
  name: string;
  fullName: string;
  owner: string;
  description: string | null;
  url: string | null;
  homepage: string | null;
  defaultBranch: string;
  isPrivate: boolean;
  stars: number;
  forks: number;
  topics: string[];
  licenseName: string | null;
  primaryLanguage: string | null;
  languages: Record<string, number>;
  allPaths: string[];
  files: ScannedFile[];
  commits: CommitSummary[];
  lastPushedAt: string | null;
}

export interface CategoryScore {
  id: "documentation" | "hygiene" | "engineering" | "activity";
  label: string;
  score: number;
  maxScore: number;
  summary: string;
  checks: {
    label: string;
    passed: boolean;
    detail: string;
  }[];
}

export interface ActionableFix {
  id: string;
  severity: FixSeverity;
  category: CategoryScore["id"];
  title: string;
  description: string;
  actionHint: string;
  impactPoints: number;
}

export interface SecretFinding {
  id: string;
  rule: string;
  severity: "critical" | "high" | "medium";
  filePath: string;
  lineNumber: number;
  preview: string;
  recommendation: string;
}

export interface StackDetection {
  primaryStack: string;
  frameworks: string[];
  languages: string[];
  packageManager: string | null;
  buildTool: string | null;
  hasTests: boolean;
  hasCI: boolean;
  hasDocker: boolean;
  installCommand: string;
  devCommand: string;
  buildCommand: string;
  testCommand: string | null;
  dependencies: string[];
  envVars: string[];
}

export interface AuditResult {
  id: string;
  auditedAt: string;
  sourceType: SourceType;
  target: string;
  repoName: string;
  fullName: string;
  owner: string;
  description: string | null;
  url: string | null;
  isPrivate: boolean;
  stars: number;
  forks: number;
  licenseName: string | null;
  defaultBranch: string;
  overallScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  readinessLabel: string;
  categories: CategoryScore[];
  fixes: ActionableFix[];
  secretFindings: SecretFinding[];
  hygieneSummary: {
    hasGitignore: boolean;
    ignoresEnv: boolean;
    hasEnvFile: boolean;
    hasEnvExample: boolean;
    hasLicense: boolean;
    hasReadme: boolean;
    filesScanned: number;
    totalTreeEntries: number;
  };
  stack: StackDetection;
  folderTree: string;
  existingReadme: string | null;
  generatedReadme: string;
  commits: CommitSummary[];
}

export interface AuditHistoryItem {
  id: string;
  auditedAt: string;
  sourceType: SourceType;
  target: string;
  fullName: string;
  overallScore: number;
  grade: AuditResult["grade"];
  primaryStack: string;
  secretCount: number;
  fixCount: number;
  audit: AuditResult;
}

export interface ProfileRepoCandidate {
  name: string;
  fullName: string;
  htmlUrl: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  updatedAt: string;
  hasDescription: boolean;
  hasTopics: boolean;
  pinScore: number;
  quickWins: string[];
}

export interface NextBuildSuggestion {
  title: string;
  why: string;
  suggestedStack: string;
  impact: string;
}

export interface ProfileAuditResult {
  username: string;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  location: string | null;
  blog: string | null;
  htmlUrl: string;
  publicRepos: number;
  followers: number;
  following: number;
  hasProfileReadmeRepo: boolean;
  profileReadmeLength: number;
  checklist: {
    id: string;
    label: string;
    passed: boolean;
    detail: string;
  }[];
  pinnedCandidates: ProfileRepoCandidate[];
  languageDistribution: { language: string; count: number }[];
  nextBuildSuggestions: NextBuildSuggestion[];
  starterProfileReadme: string;
}
