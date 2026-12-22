export type PageId =
  | 'overview'
  | 'cases'
  | 'new-case'
  | 'case-workspace'
  | 'evidence'
  | 'evidence-detail'
  | 'ai-command'
  | 'identity-graph'
  | 'financial'
  | 'threat-intel'
  | 'timeline'
  | 'reports'
  | 'tasks'
  | 'legal-requests'
  | 'cross-case'
  | 'campaigns'
  | 'communications'
  | 'audit'
  | 'agencies'
  | 'users'
  | 'settings';

export type RoleKey =
  | 'platform_admin'
  | 'agency_admin'
  | 'supervisor'
  | 'investigator'
  | 'forensic_analyst'
  | 'auditor';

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
  title: string;
  category: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'triage' | 'under_investigation' | 'pending_review' | 'report_draft' | 'approved' | 'closed';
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
  notes: CaseNote[];
  createdAt: string;
  updatedAt: string;
  evidenceCount?: number;
  pendingFindingsCount?: number;
  contradictionsCount?: number;
}

export interface EvidenceItem {
  id: string;
  evidenceCode: string;
  caseId: string;
  caseNumber?: string;
  fileName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  category: 'screenshot' | 'email' | 'document' | 'financial_csv' | 'log_json' | 'text_note' | 'audio';
  sha256Original: string;
  sha256LastVerified: string;
  verificationStatus: 'verified' | 'pending' | 'mismatch' | 'quarantined';
  lastVerifiedAt: string;
  version: number;
  sourceLabel: string;
  description: string;
  uploadedByName: string;
  uploadedAt: string;
  extractedText?: string;
  extractionMethod?: string;
  extractionTimestamp?: string;
  parsedHeaders?: Record<string, string>;
  quarantineReason?: string;
}

export interface CustodyEvent {
  id: string;
  evidenceId: string;
  action: string;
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
  evidenceId: string;
  type: string;
  rawValue: string;
  normalizedValue: string;
  sourceLocation: string;
  discoveryMethod: string;
  confidence: number;
  reviewStatus: string;
}

export interface TimelineEvent {
  id: string;
  caseId: string;
  caseNumber?: string;
  title: string;
  description: string;
  originalTimestamp: string;
  originalTimezone: string;
  timezoneKnown: boolean;
  normalizedUtc: string;
  sourceType: string;
  evidenceId?: string;
  evidenceCode?: string;
  verificationStatus: string;
  conflictNote?: string;
}

export interface FinancialTransaction {
  id: string;
  caseId: string;
  caseNumber?: string;
  evidenceId: string;
  utrReference: string;
  transactionDate: string;
  originalTimezone: string;
  payerAccount: string;
  beneficiaryAccount: string;
  beneficiaryUpi?: string;
  beneficiaryBank?: string;
  amountInr: number;
  channel: string;
  status: string;
  notes?: string;
}

export interface ThreatIntelRecord {
  id: string;
  caseId?: string;
  caseNumber?: string;
  indicatorType: string;
  rawValue: string;
  normalizedValue: string;
  defangedValue: string;
  riskAssessment: 'elevated' | 'suspicious' | 'informational' | 'unavailable';
  providerName: string;
  providerStatus: string;
  matchedPatterns: string[];
  limitations: string;
  lookedUpAt: string;
  freshness: string;
}

export interface ContradictionItem {
  id: string;
  caseId: string;
  type: string;
  severity: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  evidenceIds: string[];
  verificationQuestion: string;
  status: string;
  detectedBy: string;
  createdAt: string;
}

export interface AgentMeta {
  id: string;
  name: string;
  shortName: string;
  description: string;
}

export interface AgentRun {
  id: string;
  investigationId: string;
  caseId: string;
  agentId: string;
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

export interface StructuredFinding {
  id: string;
  runId: string;
  agentId: string;
  caseId: string;
  finding: string;
  evidenceId: string;
  sourceLocation: string;
  confidence: number;
  confidenceType: string;
  classification: string;
  requiresReview: boolean;
  reviewStatus: 'pending_review' | 'approved' | 'rejected' | 'needs_verification';
  reviewerName?: string;
  reviewNote?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface EntityNodeRecord {
  id: string;
  type: string;
  label: string;
  normalizedValue: string;
  caseIds: string[];
  evidenceIds: string[];
}

export interface EntityEdgeRecord {
  id: string;
  sourceId: string;
  targetId: string;
  relationshipType: string;
  sourceIndicator: string;
  supportingEvidenceIds: string[];
  caseIds: string[];
  discoveryMethod: string;
  confidenceType: string;
  reviewStatus: string;
  explanation: string;
}

export interface TaskRecord {
  id: string;
  caseId: string;
  caseNumber?: string;
  title: string;
  description: string;
  assigneeName: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'in_progress' | 'awaiting_approval' | 'completed';
  dueDate: string;
}

export interface LegalRequestRecord {
  id: string;
  referenceCode: string;
  caseId: string;
  caseNumber?: string;
  authorizationRef: string;
  recipientOrganization: string;
  requestType: string;
  submissionStatus: string;
  responseStatus: string;
  summary: string;
  createdByName: string;
  updatedAt: string;
  history: { timestamp: string; actor: string; note: string }[];
}

export interface ReportRecord {
  id: string;
  reportCode: string;
  caseId: string;
  caseNumber?: string;
  title: string;
  status: 'draft' | 'in_review' | 'approved_for_export';
  version: number;
  versions: { version: number; generatedAt: string; generatedByName: string; changeNote: string; summary: string }[];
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
  title: string;
  message: string;
  caseId?: string;
  severity: 'info' | 'warning' | 'alert';
  read: boolean;
  createdAt: string;
}

export const ROLE_LABELS: Record<RoleKey, string> = {
  platform_admin: 'Platform Administrator',
  agency_admin: 'Agency Administrator',
  supervisor: 'Investigation Supervisor',
  investigator: 'Cybercrime Investigator',
  forensic_analyst: 'Digital Forensic Analyst',
  auditor: 'Authorized Auditor',
};

export const PAGE_TITLES: Record<PageId, string> = {
  overview: 'Overview Dashboard',
  cases: 'Case Management',
  'new-case': 'New Investigation',
  'case-workspace': 'Case Workspace',
  evidence: 'Evidence Vault',
  'evidence-detail': 'Evidence Detail Viewer',
  'ai-command': 'AI Command Center',
  'identity-graph': 'Identity Intelligence Graph',
  financial: 'Financial Fraud Intelligence',
  'threat-intel': 'Threat Intelligence Center',
  timeline: 'Investigation Timeline',
  reports: 'Reports & Exports',
  tasks: 'Tasks & Approvals',
  'legal-requests': 'Legal Request Tracker',
  'cross-case': 'Cross-Case Intelligence',
  campaigns: 'Scam Campaign Discovery',
  communications: 'Communication Analysis',
  audit: 'Security & Audit Center',
  agencies: 'Agency Administration',
  users: 'User & Role Management',
  settings: 'Application Settings',
};
