export type RoleKey =
  | 'platform_admin'
  | 'agency_admin'
  | 'supervisor'
  | 'investigator'
  | 'forensic_analyst'
  | 'auditor';

export type CaseStatus =
  | 'open'
  | 'triage'
  | 'under_investigation'
  | 'pending_review'
  | 'report_draft'
  | 'approved'
  | 'closed';

export type CasePriority = 'critical' | 'high' | 'medium' | 'low';

export type EvidenceCategory =
  | 'screenshot'
  | 'email'
  | 'document'
  | 'financial_csv'
  | 'log_json'
  | 'text_note'
  | 'audio';

export type VerificationStatus = 'verified' | 'pending' | 'mismatch' | 'quarantined';

export type ReviewStatus = 'pending_review' | 'approved' | 'rejected' | 'needs_verification';

export type IndicatorType =
  | 'url'
  | 'domain'
  | 'ip'
  | 'email'
  | 'phone'
  | 'username'
  | 'upi'
  | 'bank_account'
  | 'utr';

export type AgentId =
  | 'intake_agent'
  | 'triage_agent'
  | 'evidence_agent'
  | 'identity_agent'
  | 'financial_agent'
  | 'threat_agent'
  | 'timeline_agent'
  | 'correlation_agent'
  | 'contradiction_agent'
  | 'report_agent';

export interface Agency {
  id: string;
  name: string;
  code: string;
  jurisdiction: string;
  units: string[];
  retentionDays: number;
  allowCrossCaseWithinAgency: boolean;
  externalAiPolicy: string;
  createdAt: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  badgeNumber: string;
  role: RoleKey;
  agencyId: string;
  unit: string;
  status: 'active' | 'suspended';
  mfaEnabled: boolean;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  badgeNumber: string;
  role: RoleKey;
  agencyId: string;
  agencyName: string;
  unit: string;
  status: 'active' | 'suspended';
  mfaEnabled: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  agencyId: string;
  createdAt: string;
  expiresAt: string;
  ipAddress: string;
  userAgent: string;
}

export interface CaseNote {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface CaseRecord {
  id: string;
  caseNumber: string;
  agencyId: string;
  sharedWithAgencyIds: string[];
  title: string;
  category: string;
  priority: CasePriority;
  status: CaseStatus;
  reportedLossInr: number;
  incidentDate: string;
  incidentTimezone: string;
  complainantLabel: string;
  complaintSummary: string;
  affectedSystems: string[];
  assignedInvestigatorId: string;
  assignedInvestigatorName: string;
  supervisorName: string;
  campaignTag?: string;
  isSynthetic: true;
  notes: CaseNote[];
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceItem {
  id: string;
  evidenceCode: string;
  caseId: string;
  agencyId: string;
  fileName: string;
  storedFileName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  category: EvidenceCategory;
  sha256Original: string;
  sha256LastVerified: string;
  verificationStatus: VerificationStatus;
  lastVerifiedAt: string;
  version: number;
  sourceLabel: string;
  description: string;
  uploadedById: string;
  uploadedByName: string;
  uploadedAt: string;
  extractedText?: string;
  extractionMethod?: string;
  extractionTimestamp?: string;
  parsedHeaders?: Record<string, string>;
  quarantineReason?: string;
  isSynthetic: true;
}

export interface CustodyEvent {
  id: string;
  evidenceId: string;
  caseId: string;
  agencyId: string;
  action:
    | 'received'
    | 'validated'
    | 'hashed'
    | 'stored_original'
    | 'extracted'
    | 'verified'
    | 'viewed'
    | 'downloaded'
    | 'quarantined'
    | 'integrity_mismatch';
  actorName: string;
  actorRole: string;
  details: string;
  hashSnapshot: string;
  previousEventHash: string;
  eventHash: string;
  timestamp: string;
}

export interface Indicator {
  id: string;
  caseId: string;
  agencyId: string;
  evidenceId: string;
  type: IndicatorType;
  rawValue: string;
  normalizedValue: string;
  sourceLocation: string;
  discoveryMethod: 'deterministic_parser' | 'ocr_gemini' | 'csv_import' | 'email_header' | 'manual';
  confidence: number;
  reviewStatus: ReviewStatus;
  createdAt: string;
}

export interface EntityNodeRecord {
  id: string;
  agencyId: string;
  type: IndicatorType | 'case';
  label: string;
  normalizedValue: string;
  caseIds: string[];
  evidenceIds: string[];
  metadata?: Record<string, string | number | boolean>;
}

export interface EntityEdgeRecord {
  id: string;
  agencyId: string;
  sourceId: string;
  targetId: string;
  relationshipType:
    | 'appeared_in_evidence'
    | 'reported_in_complaint'
    | 'same_normalized_indicator'
    | 'potential_campaign_association'
    | 'related_transaction'
    | 'investigator_confirmed';
  sourceIndicator: string;
  supportingEvidenceIds: string[];
  caseIds: string[];
  discoveryMethod: string;
  confidenceType: 'deterministic_match' | 'model_estimate' | 'investigator_confirmed';
  reviewStatus: ReviewStatus;
  explanation: string;
}

export interface TimelineEvent {
  id: string;
  caseId: string;
  agencyId: string;
  title: string;
  description: string;
  originalTimestamp: string;
  originalTimezone: string;
  timezoneKnown: boolean;
  normalizedUtc: string;
  sourceType:
    | 'complaint'
    | 'communication'
    | 'transaction'
    | 'evidence_upload'
    | 'extracted_timestamp'
    | 'investigator_activity'
    | 'ai_finding';
  evidenceId?: string;
  verificationStatus: 'reported' | 'observed' | 'system' | 'investigator_confirmed' | 'conflict';
  conflictNote?: string;
}

export interface FinancialTransaction {
  id: string;
  caseId: string;
  agencyId: string;
  evidenceId: string;
  utrReference: string;
  transactionDate: string;
  originalTimezone: string;
  payerAccount: string;
  beneficiaryAccount: string;
  beneficiaryUpi?: string;
  beneficiaryBank?: string;
  amountInr: number;
  channel: 'UPI' | 'IMPS' | 'NEFT' | 'RTGS' | 'CARD' | 'UNKNOWN';
  status: 'reported_debit' | 'duplicate_suspected' | 'repeated_beneficiary' | 'unusual_pattern';
  notes?: string;
  isSynthetic: true;
}

export interface ThreatIntelRecord {
  id: string;
  agencyId: string;
  caseId?: string;
  indicatorType: 'url' | 'domain' | 'ip';
  rawValue: string;
  normalizedValue: string;
  defangedValue: string;
  riskAssessment: 'elevated' | 'suspicious' | 'informational' | 'unavailable';
  providerName: string;
  providerStatus: 'local_synthetic_feed' | 'external_not_connected';
  matchedPatterns: string[];
  limitations: string;
  lookedUpAt: string;
  freshness: 'current' | 'stale';
}

export interface ContradictionItem {
  id: string;
  caseId: string;
  agencyId: string;
  type: 'date_discrepancy' | 'amount_discrepancy' | 'identifier_conflict' | 'missing_record' | 'evidence_gap';
  severity: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  evidenceIds: string[];
  verificationQuestion: string;
  status: 'open' | 'resolved' | 'dismissed';
  detectedBy: 'deterministic_engine' | 'contradiction_agent';
  createdAt: string;
}

export interface StructuredFinding {
  id: string;
  runId: string;
  agentId: AgentId;
  caseId: string;
  agencyId: string;
  finding: string;
  evidenceId: string;
  sourceLocation: string;
  confidence: number;
  confidenceType: 'model_estimate' | 'deterministic_match';
  classification: 'observed_indicator' | 'reported_claim' | 'analytical_pattern' | 'unverified_hypothesis' | 'gap_detected';
  requiresReview: boolean;
  reviewStatus: ReviewStatus;
  reviewerName?: string;
  reviewNote?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface AgentRun {
  id: string;
  investigationId: string;
  caseId: string;
  agencyId: string;
  agentId: AgentId;
  agentName: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  modelUsed: string;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  findingsCount: number;
  limitations: string[];
  nextStepSuggestions: string[];
  rawStructuredJson?: Record<string, unknown>;
  errorMessage?: string;
  triggeredByName: string;
}

export interface TaskRecord {
  id: string;
  caseId: string;
  agencyId: string;
  title: string;
  description: string;
  assigneeName: string;
  priority: CasePriority;
  status: 'open' | 'in_progress' | 'awaiting_approval' | 'completed';
  dueDate: string;
  createdAt: string;
}

export interface LegalRequestRecord {
  id: string;
  referenceCode: string;
  caseId: string;
  agencyId: string;
  authorizationRef: string;
  recipientOrganization: string;
  requestType: string;
  submissionStatus: 'draft' | 'logged_manual_submission' | 'awaiting_response' | 'closed';
  responseStatus: 'not_sent' | 'pending' | 'partial_received' | 'received' | 'declined';
  summary: string;
  createdByName: string;
  updatedAt: string;
  history: { timestamp: string; actor: string; note: string }[];
}

export interface ReportVersion {
  version: number;
  generatedAt: string;
  generatedByName: string;
  changeNote: string;
  summary: string;
}

export interface ReportRecord {
  id: string;
  reportCode: string;
  caseId: string;
  agencyId: string;
  title: string;
  status: 'draft' | 'in_review' | 'approved_for_export';
  version: number;
  versions: ReportVersion[];
  modelUsed: string;
  executiveSummary: string;
  investigationScope: string;
  reportedClaims: string[];
  observedEvidenceSummary: string[];
  deterministicResultsSummary: string[];
  aiHypothesesSummary: string[];
  investigatorConfirmedFindings: string[];
  financialSummary: string;
  threatIntelSummary: string;
  contradictionsSummary: string[];
  missingEvidenceGaps: string[];
  limitations: string[];
  investigatorComments: string;
  approvedByName?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  agencyId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  outcome: 'success' | 'denied' | 'warning' | 'error';
  details: string;
  ipAddress: string;
  timestamp: string;
}

export interface NotificationItem {
  id: string;
  agencyId: string;
  title: string;
  message: string;
  caseId?: string;
  severity: 'info' | 'warning' | 'alert';
  read: boolean;
  createdAt: string;
}

export interface AppSettings {
  agencyId: string;
  enforceStrictMfaBanner: boolean;
  maxUploadSizeMb: number;
  retentionPolicyDays: number;
  requireDualApprovalForExport: boolean;
  defangUrlsByDefault: boolean;
  aiModelLabel: string;
  syntheticBannerVisible: boolean;
}

export interface DatabaseSchema {
  adminClaimed: boolean;
  agencies: Agency[];
  users: User[];
  sessions: SessionRecord[];
  cases: CaseRecord[];
  evidenceItems: EvidenceItem[];
  custodyEvents: CustodyEvent[];
  indicators: Indicator[];
  entityNodes: EntityNodeRecord[];
  entityEdges: EntityEdgeRecord[];
  timelineEvents: TimelineEvent[];
  transactions: FinancialTransaction[];
  threatIntel: ThreatIntelRecord[];
  contradictions: ContradictionItem[];
  agentRuns: AgentRun[];
  findings: StructuredFinding[];
  tasks: TaskRecord[];
  legalRequests: LegalRequestRecord[];
  reports: ReportRecord[];
  auditEvents: AuditEvent[];
  notifications: NotificationItem[];
  settings: AppSettings[];
}
