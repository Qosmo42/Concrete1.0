export interface BusinessKeywordItem {
  id: string;
  siteId: string | null;
  siteName: string;
  siteFullName: string;
  keyword: string;
  category: string;
  synonyms: string[];
  priority: 'high' | 'medium' | 'low';
  intentHint: string;
  hitCount: number;
  enabled: boolean;
  coveredFaqCount: number;
  publishedFaqCount: number;
  linkedFaqs: Array<{ id: string; slug: string; question: string; status: string }>;
  updatedAt: string;
}

export interface KeywordsListResponse {
  summary: {
    total: number;
    highPriority: number;
    covered: number;
    uncovered: number;
    coverageRate: number;
  };
  categories: string[];
  items: BusinessKeywordItem[];
}

export interface FaqItem {
  id: string;
  siteId: string | null;
  siteName: string;
  siteFullName: string;
  siteKey: string | null;
  slug: string;
  publicUrl: string | null;
  question: string;
  summary: string;
  answerMd: string;
  category: string;
  keywords: string[];
  audience: 'public' | 'authenticated' | 'vip';
  status: 'draft' | 'pending_review' | 'published' | 'archived';
  version: number;
  confidence: number;
  sourceConversationCount: number;
  buyerSourced?: boolean;
  sourceKbCount: number;
  knowledgeSourceId: string | null;
  storageMdUrl: string | null;
  storageHtmlUrl: string | null;
  questionHitCount: number;
  pageViews: number;
  helpfulYes: number;
  helpfulNo: number;
  helpfulRate: number | null;
  pendingRevisionCount: number;
  publishedAt: string | null;
  updatedAt: string;
}

export interface FaqRevisionItem {
  id: string;
  version: number;
  action: 'create' | 'ai_enrich' | 'manual_edit' | 'rollback';
  triggerSource: string;
  triggerConversationId: string | null;
  changeSummary: string;
  prevQuestion: string | null;
  prevAnswerMd: string | null;
  newQuestion: string;
  newAnswerMd: string;
  status: 'applied' | 'pending_approval' | 'rejected';
  createdBy: string;
  createdAt: string;
}

export interface FaqDetail extends FaqItem {
  answerHtml: string;
  revisions: FaqRevisionItem[];
  linkedConversations: Array<{
    id: string;
    summary: string;
    status: string;
    visitorName: string;
    updatedAt: string;
  }>;
}

export interface FaqListResponse {
  summary: {
    total: number;
    published: number;
    publicPages: number;
    pendingReview: number;
    totalViews: number;
    totalQuestionHits: number;
  };
  items: FaqItem[];
}

export interface PendingRevisionItem {
  id: string;
  faqId: string;
  slug: string;
  siteName: string;
  faqStatus: string;
  audience: string;
  category: string;
  version: number;
  action: string;
  triggerSource: string;
  triggerConversationId: string | null;
  changeSummary: string;
  prevQuestion: string | null;
  prevAnswerMd: string | null;
  newQuestion: string;
  newAnswerMd: string;
  buyerConverted?: boolean;
  createdBy: string;
  createdAt: string;
}

export interface FaqJobItem {
  id: string;
  triggerType: string;
  conversationId: string | null;
  siteId: string | null;
  siteName: string;
  analyzedMessageCount: number;
  inputText: string;
  extractedQuestion: string;
  matchedKeywords: string[];
  candidateFaqs: Array<{
    id: string;
    slug: string;
    question: string;
    similarity: number;
    version: number;
    status: string;
  }>;
  decision: 'create' | 'update' | 'skip';
  decisionReason: string;
  targetFaqId: string | null;
  targetSlug: string | null;
  targetQuestion: string | null;
  targetPublicUrl: string | null;
  confidence: number | null;
  engineMode: string;
  status: string;
  createdAt: string;
}

export type DisabledPortalAction = 'not_found' | 'redirect' | 'maintenance';

export interface FaqHeaderLink {
  label: string;
  url: string;
  external?: boolean;
}

export interface SiteFaqConfig {
  faqEnabled: boolean;
  portalEnabled: boolean;
  disabledAction: DisabledPortalAction;
  redirectUrl: string;
  redirectStatus: 301 | 302;
  preservePathOnRedirect: boolean;
  allowDefaultPathAccess: boolean;
  forcePrimaryDomain: boolean;
  includeGlobalFaqs: boolean;
  pageSize: number;
  portalTitle: string;
  portalSubtitle: string;
  logoUrl: string;
  faviconUrl: string;
  homeUrl: string;
  footerText: string;
  headerLinks: FaqHeaderLink[];
  seoDescription: string;
  seoRobotsIndex: boolean;
  embedWidget: boolean;
  themeKey: string;
  customCss: string;
}

export interface SiteFaqDomainInfo {
  id: string;
  siteId: string;
  domain: string;
  isPrimary: boolean;
  protocol: 'http' | 'https';
  verificationStatus: 'pending' | 'verified' | 'failed';
  dnsRecordType: 'CNAME' | 'A';
  resolvedTargets: string[];
  lastCheckedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FaqPortalThemeItem {
  themeKey: string;
  name: string;
  version: string;
  description: string;
  activeReleaseNo: string | null;
  releaseCount: number;
  lastNote: string;
  lastDeployedAt: string | null;
  boundSites: Array<{ id: string; siteKey: string; name: string }>;
}

export interface FaqAutomationSettings {
  moduleEnabled: boolean;
  hideMenuWhenDisabled: boolean;
  publicPortalEnabled: boolean;
  globalHubEnabled: boolean;
  disabledPortalAction: DisabledPortalAction;
  disabledRedirectUrl: string;
  disabledRedirectStatus: 301 | 302;
  cnameTarget: string;
  defaultThemeKey: string;
  autoTriggerOnResolve: boolean;
  autoPublishEnabled: boolean;
  autoPublishConfidence: number;
  requireReviewForUpdates: boolean;
  duplicateSimilarityThreshold: number;
  syncToKnowledgeBase: boolean;
}

export interface FaqGenerateTopicOutput {
  jobId: string;
  decision: 'create' | 'update' | 'skip';
  decisionReason: string;
  extractedQuestion: string;
  matchedKeywords: string[];
  confidence: number;
  appliedStatus: string | null;
  targetFaq: {
    id: string;
    slug: string;
    question: string;
    status: string;
    version: number;
    publicUrl: string | null;
  } | null;
  revisionId: string | null;
}
