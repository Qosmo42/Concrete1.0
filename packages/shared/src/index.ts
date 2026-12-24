export type ConversationStatus =
  | 'ai_active'
  | 'handoff_pending'
  | 'human_active'
  | 'resolved';

export type MessageSenderType = 'visitor' | 'ai' | 'agent' | 'system';

export type KnowledgeSourceType = 'sitemap' | 'file' | 'faq' | 'api';
export type KnowledgeAudience = 'public' | 'authenticated' | 'vip';

export type ConnectorProtocol = 'mcp' | 'rest';

export interface ProactiveRule {
  id: string;
  path: string;
  dwellSec: number;
  message: string;
  enabled: boolean;
}

export interface SiteThemeConfig {
  themeColor: string;
  position: 'right' | 'left';
  brandTitle: string;
  welcome: string;
  quickPrompts: string[];
  spaTracking: boolean;
  hmacEnabled: boolean;
  kbScope: string;
  hostStyle: 'corp' | 'saas' | 'docs' | 'shop';
  shortName: string;
  routes: Array<{ path: string; title: string }>;
}

export interface ModelPolicyConfig {
  routerModel: string;
  reasonerModel: string;
  confidenceThreshold: number;
  refundCapCny: number;
  supervisorEnabled: boolean;
}

export interface ToolCallRecord {
  name: string;
  args: string;
  result: string;
  status?: 'ok' | 'blocked' | 'error';
  latencyMs?: number;
}

export interface CitationItem {
  title: string;
  sourceId?: string;
  score?: number;
  faqSlug?: string;
}

export type KeywordPriority = 'high' | 'medium' | 'low';
export type FaqStatus = 'draft' | 'pending_review' | 'published' | 'archived';
export type FaqDecision = 'create' | 'update' | 'skip';

export interface FaqAutomationPolicy {
  autoTriggerOnResolve: boolean;
  autoPublishEnabled: boolean;
  autoPublishConfidence: number;
  requireReviewForUpdates: boolean;
  duplicateSimilarityThreshold: number;
  syncToKnowledgeBase: boolean;
}
