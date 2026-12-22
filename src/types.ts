export type JobPlatform =
  | 'Direct ATS'
  | 'LinkedIn'
  | 'Shine'
  | 'Naukri'
  | 'Glassdoor'
  | 'Indeed'
  | 'Y Combinator'
  | 'RemoteOK'
  | 'WeWorkRemotely'
  | 'Remotive'
  | 'Himalayas'
  | 'Jobicy'
  | 'Arbeitnow'
  | 'Custom Feed';

export type CompanyCategory = 'product' | 'service' | 'startup';

export type DepartmentId =
  | 'all'
  | 'software-fullstack'
  | 'frontend-mobile'
  | 'backend-cloud'
  | 'data-ai'
  | 'analytics-bi'
  | 'qa-security'
  | 'product'
  | 'design'
  | 'marketing'
  | 'sales-bd'
  | 'consulting-erp'
  | 'finance'
  | 'operations'
  | 'hr-people'
  | 'support';

export interface IndianCity {
  name: string;
  state: string;
  lat: number;
  lon: number;
  tier: 'popular' | 'regional';
  aliases: string[];
}

export interface DepartmentOption {
  id: DepartmentId;
  label: string;
  shortLabel: string;
}

export interface AuthenticityReport {
  score: number;
  verified: boolean;
  linkVerified: boolean;
  linkStatus?: number;
  badges: string[];
  rejectionReasons: string[];
}

export interface JdSummary {
  overview: string;
  responsibilities: string[];
  requirements: string[];
}

export interface RankedJob {
  id: string;
  title: string;
  company: string;
  companyDomain?: string;
  companyCategory: CompanyCategory;
  careerPageUrl?: string;
  city: string;
  rawLocation: string;
  department: Exclude<DepartmentId, 'all'>;
  platform: JobPlatform;
  applyUrl: string;
  description: string;
  jdSummary?: JdSummary;
  salary?: string;
  experienceLevel?: string;
  employmentType?: string;
  postedAt: number;
  expiresAt: number;
  sourceKind: 'live-api' | 'live-ats';
  authenticity: AuthenticityReport;
  skills: string[];
  queueIndex: number;
  matchScore?: number;
  matchedSkills?: string[];
  matchedTitleReason?: string;
}

export interface ResumeProfile {
  fileName?: string;
  extractedTitles: string[];
  skills: string[];
  suggestedDepartment: DepartmentId;
  experienceYears?: number;
  summaryText: string;
  tokens: string[];
}

export interface SourceStatus {
  id: string;
  name: string;
  configured: boolean;
  kind: 'ats' | 'portal' | 'aggregator';
  note: string;
}

export interface CompanyDirectoryItem {
  name: string;
  domain: string;
  category: CompanyCategory;
  careerUrl: string;
  atsProvider?: 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters' | 'workday' | 'workable';
  atsSlug?: string;
  liveFeedSupported: boolean;
}

export interface CrawlerStatus {
  intervalMinutes: number;
  lastCrawlAt: number;
  nextCrawlAt: number;
  cycleCount: number;
  boardsIndexed: number;
  linksScanned: number;
  deadLinksBlocked: number;
  duplicatesRemoved: number;
  isCrawling?: boolean;
}

export interface JobsResponse {
  now: number;
  windowHours: number;
  city: string;
  department: DepartmentId;
  companyCategory: 'all' | CompanyCategory;
  sortMode: 'oldest' | 'latest';
  jobs: RankedJob[];
  crawler: CrawlerStatus;
  stats: {
    totalActive: number;
    expiredPurged: number;
    scamBlocked: number;
    liveCount: number;
    liveAtsBoards: number;
    directoryCount: number;
  };
  sources: SourceStatus[];
}
