import {
  pgTable,
  uuid,
  text,
  jsonb,
  boolean,
  integer,
  numeric,
  timestamp,
  unique,
  index,
} from 'drizzle-orm/pg-core';

export const tenants = pgTable('tenants', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  plan: text('plan').notNull().default('starter'),
  modelPolicyJson: jsonb('model_policy_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sites = pgTable('sites', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  siteKey: text('site_key').notNull().unique(),
  name: text('name').notNull(),
  allowedDomains: text('allowed_domains').array().notNull().default([]),
  hmacSecretEnc: text('hmac_secret_enc'),
  themeJson: jsonb('theme_json').notNull().default({}),
  proactiveRulesJson: jsonb('proactive_rules_json').notNull().default([]),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const visitors = pgTable('visitors', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  siteId: uuid('site_id')
    .notNull()
    .references(() => sites.id, { onDelete: 'cascade' }),
  externalUserId: text('external_user_id'),
  hmacVerified: boolean('hmac_verified').notNull().default(false),
  name: text('name'),
  email: text('email'),
  attributesJson: jsonb('attributes_json').notNull().default({}),
  lastPageUrl: text('last_page_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const conversations = pgTable('conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  siteId: uuid('site_id')
    .notNull()
    .references(() => sites.id, { onDelete: 'cascade' }),
  visitorId: uuid('visitor_id')
    .notNull()
    .references(() => visitors.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('ai_active'),
  assigneeAgentId: text('assignee_agent_id'),
  aiConfidenceAvg: numeric('ai_confidence_avg', { precision: 4, scale: 3 }),
  sentiment: text('sentiment'),
  summary: text('summary'),
  resolvedBy: text('resolved_by'),
  leadCaptured: boolean('lead_captured').notNull().default(false),
  entryChannel: text('entry_channel').notNull().default('widget_embedded'),
  visitorTurnCount: integer('visitor_turn_count').notNull().default(0),
  aiTurnCount: integer('ai_turn_count').notNull().default(0),
  leadCardShownCount: integer('lead_card_shown_count').notNull().default(0),
  leadCardFirstTurn: integer('lead_card_first_turn'),
  highIntentHit: boolean('high_intent_hit').notNull().default(false),
  leadObjectionHit: boolean('lead_objection_hit').notNull().default(false),
  lastVisitorMessage: text('last_visitor_message').notNull().default(''),
  evolutionAnalyzedAt: timestamp('evolution_analyzed_at', { withTimezone: true }),
  evolutionAnalyzedTurn: integer('evolution_analyzed_turn').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const messages = pgTable('messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  conversationId: uuid('conversation_id')
    .notNull()
    .references(() => conversations.id, { onDelete: 'cascade' }),
  senderType: text('sender_type').notNull(),
  content: text('content').notNull(),
  citationsJson: jsonb('citations_json').notNull().default([]),
  toolCallsJson: jsonb('tool_calls_json').notNull().default([]),
  confidence: numeric('confidence', { precision: 4, scale: 3 }),
  internalNote: boolean('internal_note').notNull().default(false),
  leadCardShown: boolean('lead_card_shown').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const knowledgeSources = pgTable('knowledge_sources', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  sourceUrl: text('source_url'),
  rawContent: text('raw_content'),
  chunkMode: text('chunk_mode').notNull().default('program'),
  chunkConfigJson: jsonb('chunk_config_json').notNull().default({}),
  siteIds: uuid('site_ids').array().notNull().default([]),
  audience: text('audience').notNull().default('public'),
  syncStatus: text('sync_status').notNull().default('pending'),
  chunkCount: integer('chunk_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const knowledgeChunks = pgTable('knowledge_chunks', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  sourceId: uuid('source_id')
    .notNull()
    .references(() => knowledgeSources.id, { onDelete: 'cascade' }),
  siteIds: uuid('site_ids').array().notNull().default([]),
  audience: text('audience').notNull().default('public'),
  content: text('content').notNull(),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const procedures = pgTable('procedures', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  siteIds: uuid('site_ids').array().notNull().default([]),
  requireAuth: boolean('require_auth').notNull().default(false),
  triggerDesc: text('trigger_desc').notNull(),
  stepsMd: text('steps_md').notNull(),
  toolIds: uuid('tool_ids').array().notNull().default([]),
  guardrailsJson: jsonb('guardrails_json').notNull().default({}),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const connectors = pgTable('connectors', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  name: text('name').notNull(),
  endpoint: text('endpoint').notNull(),
  authConfigEnc: text('auth_config_enc'),
  schemaJson: jsonb('schema_json').notNull().default({}),
  timeoutMs: integer('timeout_ms').notNull().default(10000),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const qaEvaluations = pgTable('qa_evaluations', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  conversationId: uuid('conversation_id')
    .notNull()
    .references(() => conversations.id, { onDelete: 'cascade' }),
  accuracyScore: numeric('accuracy_score', { precision: 4, scale: 2 }),
  toneScore: numeric('tone_score', { precision: 4, scale: 2 }),
  resolved: boolean('resolved'),
  knowledgeGapTopic: text('knowledge_gap_topic'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const businessKeywords = pgTable('business_keywords', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  siteId: uuid('site_id').references(() => sites.id, { onDelete: 'cascade' }),
  keyword: text('keyword').notNull(),
  category: text('category').notNull().default('产品能力'),
  synonyms: text('synonyms').array().notNull().default([]),
  priority: text('priority').notNull().default('medium'),
  intentHint: text('intent_hint').notNull().default(''),
  hitCount: integer('hit_count').notNull().default(0),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const faqDocuments = pgTable('faq_documents', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  siteId: uuid('site_id').references(() => sites.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  question: text('question').notNull(),
  summary: text('summary').notNull().default(''),
  answerMd: text('answer_md').notNull(),
  answerHtml: text('answer_html').notNull().default(''),
  category: text('category').notNull().default('常见问题'),
  keywords: text('keywords').array().notNull().default([]),
  keywordIds: uuid('keyword_ids').array().notNull().default([]),
  audience: text('audience').notNull().default('public'),
  status: text('status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  confidence: numeric('confidence', { precision: 4, scale: 3 }).notNull().default('0.850'),
  sourceConversationIds: uuid('source_conversation_ids').array().notNull().default([]),
  sourceKbIds: uuid('source_kb_ids').array().notNull().default([]),
  knowledgeSourceId: uuid('knowledge_source_id').references(() => knowledgeSources.id, {
    onDelete: 'set null',
  }),
  storageMdUrl: text('storage_md_url'),
  storageHtmlUrl: text('storage_html_url'),
  questionHitCount: integer('question_hit_count').notNull().default(1),
  pageViews: integer('page_views').notNull().default(0),
  helpfulYes: integer('helpful_yes').notNull().default(0),
  helpfulNo: integer('helpful_no').notNull().default(0),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const faqRevisions = pgTable('faq_revisions', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  faqId: uuid('faq_id')
    .notNull()
    .references(() => faqDocuments.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  action: text('action').notNull(),
  triggerSource: text('trigger_source').notNull().default('conversation'),
  triggerConversationId: uuid('trigger_conversation_id').references(() => conversations.id, {
    onDelete: 'set null',
  }),
  changeSummary: text('change_summary').notNull().default(''),
  prevQuestion: text('prev_question'),
  prevAnswerMd: text('prev_answer_md'),
  newQuestion: text('new_question').notNull(),
  newAnswerMd: text('new_answer_md').notNull(),
  diffMetaJson: jsonb('diff_meta_json').notNull().default({}),
  status: text('status').notNull().default('applied'),
  createdBy: text('created_by').notNull().default('ai-faq-agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const faqGenerationJobs = pgTable('faq_generation_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  triggerType: text('trigger_type').notNull(),
  conversationId: uuid('conversation_id').references(() => conversations.id, {
    onDelete: 'set null',
  }),
  siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
  analyzedMessageCount: integer('analyzed_message_count').notNull().default(0),
  inputText: text('input_text').notNull().default(''),
  extractedQuestion: text('extracted_question').notNull().default(''),
  matchedKeywords: text('matched_keywords').array().notNull().default([]),
  candidateFaqsJson: jsonb('candidate_faqs_json').notNull().default([]),
  decision: text('decision').notNull(),
  decisionReason: text('decision_reason').notNull().default(''),
  targetFaqId: uuid('target_faq_id').references(() => faqDocuments.id, { onDelete: 'set null' }),
  revisionId: uuid('revision_id').references(() => faqRevisions.id, { onDelete: 'set null' }),
  confidence: numeric('confidence', { precision: 4, scale: 3 }),
  engineMode: text('engine_mode').notNull().default('hybrid-rag-deterministic'),
  status: text('status').notNull().default('completed'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const leadConversationInsights = pgTable(
  'lead_conversation_insights',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id'),
    attributionType: text('attribution_type').notNull().default('agent_persuaded'),
    buyerCoreIntent: text('buyer_core_intent').notNull().default(''),
    convertedAtTurn: integer('converted_at_turn').notNull().default(1),
    winningUtterance: text('winning_utterance').notNull().default(''),
    visitorTriggerQuote: text('visitor_trigger_quote').notNull().default(''),
    effectiveHook: text('effective_hook').notNull().default(''),
    objectionResolved: text('objection_resolved').notNull().default(''),
    tacticTags: text('tactic_tags').array().notNull().default([]),
    coachingTakeaway: text('coaching_takeaway').notNull().default(''),
    extractedFaqCount: integer('extracted_faq_count').notNull().default(0),
    confidence: numeric('confidence', { precision: 4, scale: 3 }).notNull().default('0.850'),
    engineMode: text('engine_mode').notNull().default('hybrid-deterministic'),
    usedInProposal: boolean('used_in_proposal').notNull().default(false),
    analyzedTurnCount: integer('analyzed_turn_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('uq_lead_conversation_insights_conv').on(t.tenantId, t.conversationId),
    index('idx_lead_conv_insights_site_created').on(t.tenantId, t.siteId, t.attributionType, t.createdAt),
  ],
);

export const promptOptimizationProposals = pgTable(
  'prompt_optimization_proposals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'cascade' }),
    promptId: uuid('prompt_id'),
    targetScope: text('target_scope').notNull(),
    targetField: text('target_field').notNull(),
    patchMode: text('patch_mode').notNull().default('replace_section'),
    title: text('title').notNull(),
    diagnosisSummary: text('diagnosis_summary').notNull().default(''),
    expectedImpact: text('expected_impact').notNull().default(''),
    beforeValue: text('before_value').notNull().default(''),
    suggestedValue: text('suggested_value').notNull(),
    snippetOnly: text('snippet_only').notNull().default(''),
    replayTestMessage: text('replay_test_message').notNull().default(''),
    replayHistoryJson: jsonb('replay_history_json').notNull().default([]),
    evidenceJson: jsonb('evidence_json').notNull().default({}),
    sourceConversationIds: uuid('source_conversation_ids').array().notNull().default([]),
    sourceInsightIds: uuid('source_insight_ids').array().notNull().default([]),
    fingerprint: text('fingerprint').notNull().default(''),
    confidence: numeric('confidence', { precision: 4, scale: 3 }).notNull().default('0.850'),
    engineMode: text('engine_mode').notNull().default('hybrid-deterministic'),
    status: text('status').notNull().default('pending'),
    appliedValue: text('applied_value'),
    appliedPromptRevisionId: uuid('applied_prompt_revision_id'),
    prevSnapshotJson: jsonb('prev_snapshot_json'),
    baselineMetricsJson: jsonb('baseline_metrics_json').notNull().default({}),
    rejectReason: text('reject_reason'),
    reviewedBy: text('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_prompt_opt_proposals_tenant_status').on(t.tenantId, t.status, t.createdAt),
    index('idx_prompt_opt_proposals_site_status').on(t.tenantId, t.siteId, t.status, t.createdAt),
    index('idx_prompt_opt_proposals_fingerprint').on(t.tenantId, t.fingerprint, t.status),
  ],
);
