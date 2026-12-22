import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { z } from 'zod';
import {
  ORIGINALS_DIR,
  appendAudit,
  appendCustodyEvent,
  canAccessCase,
  createSession,
  findUserBySessionToken,
  getDb,
  hasPermission,
  revokeSession,
  safeResolveOriginal,
  saveDb,
  toPublicUser,
  verifyPassword,
} from './server/db';
import { hashPassword } from './server/seedData';
import {
  ALLOWED_EXTENSIONS,
  MAX_FILE_SIZE_BYTES,
  computeSha256,
  computeTextSimilarity,
  detectCaseContradictions,
  evaluateThreatIndicator,
  extractIndicatorsFromText,
  parseEmlContent,
  parseTransactionsCsv,
  verifyMagicBytes,
} from './server/forensics';
import {
  AGENT_CATALOG,
  SENTRIX_AI_MODEL,
  extractOcrWithGemini,
  generateStructuredReportDraft,
  runSpecializedAgent,
  type AgentCaseContext,
} from './server/gemini';
import type { AgentId, CaseRecord, EvidenceItem, ReportRecord, User } from './server/types';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '16mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple in-memory rate limiter for auth endpoints
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function rateLimitAuth(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    authAttempts.set(key, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  entry.count++;
  if (entry.count > 30) {
    return res.status(429).json({ error: 'Too many authentication requests. Please wait a minute.' });
  }
  return next();
}

interface AuthedRequest extends Request {
  user?: User;
  token?: string;
}

function getBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  const user = findUserBySessionToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  req.user = user;
  req.token = token;
  return next();
}

function requirePerm(permission: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!hasPermission(req.user.role, permission)) {
      appendAudit({
        agencyId: req.user.agencyId,
        actorId: req.user.id,
        actorName: req.user.fullName,
        actorRole: req.user.role,
        action: `access.denied.${permission}`,
        resourceType: 'permission',
        resourceId: permission,
        outcome: 'denied',
        details: `Role ${req.user.role} lacks required permission ${permission}.`,
        ipAddress: req.ip || 'unknown',
      });
      return res.status(403).json({ error: `Permission denied: requires ${permission}` });
    }
    return next();
  };
}

function getAuthorizedCases(user: User): CaseRecord[] {
  const db = getDb();
  if (user.role === 'platform_admin') return [];
  return db.cases.filter((c) => canAccessCase(user, c.agencyId, c.sharedWithAgencyIds));
}

function buildAgentContext(caseRecord: CaseRecord): AgentCaseContext {
  const db = getDb();
  const evidence = db.evidenceItems.filter((e) => e.caseId === caseRecord.id && e.agencyId === caseRecord.agencyId);
  const indicators = db.indicators.filter((i) => i.caseId === caseRecord.id && i.agencyId === caseRecord.agencyId);
  const transactions = db.transactions.filter((t) => t.caseId === caseRecord.id && t.agencyId === caseRecord.agencyId);
  const threatIntel = db.threatIntel.filter((t) => t.caseId === caseRecord.id && t.agencyId === caseRecord.agencyId);
  const timeline = db.timelineEvents
    .filter((t) => t.caseId === caseRecord.id && t.agencyId === caseRecord.agencyId)
    .sort((a, b) => a.normalizedUtc.localeCompare(b.normalizedUtc));
  const contradictions = db.contradictions.filter((c) => c.caseId === caseRecord.id && c.agencyId === caseRecord.agencyId);

  // Compute authorized cross-case overlaps strictly within the same agency
  const agencyCases = db.cases.filter((c) => c.agencyId === caseRecord.agencyId && c.id !== caseRecord.id);
  const caseIndicatorValues = new Set(indicators.map((i) => `${i.type}:${i.normalizedValue}`));
  const overlapsMap = new Map<string, { indicator: string; type: string; matchedCaseNumbers: Set<string> }>();
  for (const other of agencyCases) {
    const otherInds = db.indicators.filter((i) => i.caseId === other.id && i.agencyId === caseRecord.agencyId);
    for (const oi of otherInds) {
      const key = `${oi.type}:${oi.normalizedValue}`;
      if (caseIndicatorValues.has(key)) {
        if (!overlapsMap.has(key)) {
          overlapsMap.set(key, { indicator: oi.normalizedValue, type: oi.type, matchedCaseNumbers: new Set() });
        }
        overlapsMap.get(key)!.matchedCaseNumbers.add(other.caseNumber);
      }
    }
  }

  return {
    caseRecord,
    evidence,
    indicators,
    transactions,
    threatIntel,
    timeline,
    contradictions,
    crossCaseOverlaps: [...overlapsMap.values()].map((o) => ({
      indicator: o.indicator,
      type: o.type,
      matchedCaseNumbers: [...o.matchedCaseNumbers],
    })),
  };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Health check
app.get('/api/v1/health', (_req, res) => {
  const db = getDb();
  res.json({
    status: 'ok',
    service: 'SENTRIX AI Investigation Platform API',
    timestamp: new Date().toISOString(),
    syntheticDemoMode: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    adminClaimed: db.adminClaimed || Boolean(process.env.SENTRIX_ADMIN_PASSCODE),
    caseCount: db.cases.length,
    evidenceCount: db.evidenceItems.length,
  });
});

// Auth status for login screen
app.get('/api/v1/auth/status', (_req, res) => {
  const db = getDb();
  const envOverride = Boolean(process.env.SENTRIX_ADMIN_PASSCODE && process.env.SENTRIX_ADMIN_PASSCODE.trim().length > 0);
  res.json({
    adminSetupRequired: !db.adminClaimed && !envOverride,
    envPasscodeConfigured: envOverride,
    syntheticDemoAvailable: true,
    agencies: db.agencies.map((a) => ({ id: a.id, name: a.name, code: a.code })),
    roles: [
      { key: 'investigator', label: 'Cybercrime Investigator', agencyId: 'agency-ncfu' },
      { key: 'supervisor', label: 'Investigation Supervisor', agencyId: 'agency-ncfu' },
      { key: 'forensic_analyst', label: 'Digital Forensic Analyst', agencyId: 'agency-ncfu' },
      { key: 'auditor', label: 'Authorized Auditor', agencyId: 'agency-ncfu' },
    ],
  });
});

// First-run administrator claim/setup
app.post('/api/v1/auth/setup-admin', rateLimitAuth, (req, res) => {
  const db = getDb();
  const envOverride = Boolean(process.env.SENTRIX_ADMIN_PASSCODE && process.env.SENTRIX_ADMIN_PASSCODE.trim().length > 0);
  if (db.adminClaimed || envOverride) {
    return res.status(409).json({ error: 'Administrator credentials are already configured.' });
  }
  const schema = z.object({
    fullName: z.string().min(2).max(80),
    email: z.string().email(),
    password: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please supply a valid name, email, and password (8+ characters).' });
  }
  const { salt, hash } = hashPassword(parsed.data.password);
  const newUser: User = {
    id: `usr-admin-${crypto.randomUUID().slice(0, 8)}`,
    email: parsed.data.email.toLowerCase(),
    fullName: parsed.data.fullName.trim(),
    badgeNumber: 'SX-ADM-001',
    role: 'agency_admin',
    agencyId: 'agency-ncfu',
    unit: 'Supervisory Review',
    status: 'active',
    mfaEnabled: true,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
  };
  db.users.push(newUser);
  db.adminClaimed = true;
  saveDb();

  const { token, record } = createSession(newUser, req.ip || 'unknown', String(req.headers['user-agent'] || ''));
  appendAudit({
    agencyId: newUser.agencyId,
    actorId: newUser.id,
    actorName: newUser.fullName,
    actorRole: newUser.role,
    action: 'auth.admin_claimed',
    resourceType: 'user',
    resourceId: newUser.id,
    outcome: 'success',
    details: 'First-run agency administrator account claimed with scrypt password hash.',
    ipAddress: req.ip || 'unknown',
  });
  return res.status(201).json({
    token,
    expiresAt: record.expiresAt,
    user: toPublicUser(newUser),
  });
});

// Standard credential login
app.post('/api/v1/auth/login', rateLimitAuth, (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid email and password are required.' });
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  const envPasscode = process.env.SENTRIX_ADMIN_PASSCODE?.trim();

  let passwordValid = false;
  if (user && user.status === 'active') {
    if (envPasscode && (user.role === 'agency_admin' || user.role === 'platform_admin')) {
      const a = Buffer.from(parsed.data.password);
      const b = Buffer.from(envPasscode);
      passwordValid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      passwordValid = verifyPassword(parsed.data.password, user.passwordSalt, user.passwordHash);
    }
  }

  if (!user || !passwordValid) {
    appendAudit({
      agencyId: user?.agencyId ?? 'agency-ncfu',
      actorId: user?.id ?? 'unknown',
      actorName: email,
      actorRole: 'unauthenticated',
      action: 'auth.login_failed',
      resourceType: 'session',
      resourceId: email,
      outcome: 'denied',
      details: 'Invalid credentials or suspended account.',
      ipAddress: req.ip || 'unknown',
    });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const { token, record } = createSession(user, req.ip || 'unknown', String(req.headers['user-agent'] || ''));
  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'auth.login',
    resourceType: 'session',
    resourceId: user.id,
    outcome: 'success',
    details: 'Authenticated via credential sign-in.',
    ipAddress: req.ip || 'unknown',
  });
  return res.json({
    token,
    expiresAt: record.expiresAt,
    user: toPublicUser(user),
  });
});

// Isolated synthetic demonstration session launcher (explicitly labeled synthetic sandbox)
app.post('/api/v1/auth/demo-session', rateLimitAuth, (req, res) => {
  const schema = z.object({
    role: z.enum(['investigator', 'supervisor', 'forensic_analyst', 'auditor']).default('investigator'),
    agencyId: z.enum(['agency-ncfu', 'agency-sfcc']).default('agency-ncfu'),
  });
  const parsed = schema.safeParse(req.body ?? {});
  const targetRole = parsed.success ? parsed.data.role : 'investigator';
  const targetAgency = parsed.success ? parsed.data.agencyId : 'agency-ncfu';
  const db = getDb();

  const user =
    db.users.find((u) => u.agencyId === targetAgency && u.role === targetRole && u.status === 'active') ??
    db.users.find((u) => u.agencyId === targetAgency && u.status === 'active');

  if (!user) {
    return res.status(404).json({ error: 'Synthetic sandbox user not available.' });
  }

  const { token, record } = createSession(user, req.ip || 'unknown', String(req.headers['user-agent'] || ''));
  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'auth.demo_sandbox_login',
    resourceType: 'session',
    resourceId: user.id,
    outcome: 'success',
    details: `Entered isolated synthetic demonstration workspace as ${user.role} (${user.agencyId}).`,
    ipAddress: req.ip || 'unknown',
  });
  return res.json({
    token,
    expiresAt: record.expiresAt,
    user: toPublicUser(user),
  });
});

app.post('/api/v1/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.token) revokeSession(req.token);
  appendAudit({
    agencyId: req.user!.agencyId,
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: 'auth.logout',
    resourceType: 'session',
    resourceId: req.user!.id,
    outcome: 'success',
    details: 'User session terminated cleanly.',
    ipAddress: req.ip || 'unknown',
  });
  res.json({ ok: true });
});

app.get('/api/v1/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: toPublicUser(req.user!) });
});

// Dashboard Overview
app.get('/api/v1/dashboard', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const cases = getAuthorizedCases(user);
  const caseIds = new Set(cases.map((c) => c.id));
  const evidence = db.evidenceItems.filter((e) => caseIds.has(e.caseId));
  const findings = db.findings.filter((f) => caseIds.has(f.caseId));
  const pendingFindings = findings.filter((f) => f.reviewStatus === 'pending_review');
  const contradictions = db.contradictions.filter((c) => caseIds.has(c.caseId) && c.status === 'open');
  const tasks = db.tasks.filter((t) => caseIds.has(t.caseId) && t.status !== 'completed');
  const reports = db.reports.filter((r) => caseIds.has(r.caseId));
  const audit = db.auditEvents.filter((a) => a.agencyId === user.agencyId).slice(0, 8);
  const transactions = db.transactions.filter((t) => caseIds.has(t.caseId));

  // Category breakdown
  const catMap = new Map<string, { category: string; count: number; lossInr: number }>();
  for (const c of cases) {
    const existing = catMap.get(c.category) ?? { category: c.category, count: 0, lossInr: 0 };
    existing.count++;
    existing.lossInr += c.reportedLossInr;
    catMap.set(c.category, existing);
  }

  // Status breakdown
  const statusMap = new Map<string, number>();
  for (const c of cases) {
    statusMap.set(c.status, (statusMap.get(c.status) ?? 0) + 1);
  }

  // Cross-case shared indicator count
  const indToCases = new Map<string, Set<string>>();
  for (const ind of db.indicators.filter((i) => caseIds.has(i.caseId))) {
    const k = `${ind.type}:${ind.normalizedValue}`;
    if (!indToCases.has(k)) indToCases.set(k, new Set());
    indToCases.get(k)!.add(ind.caseId);
  }
  const sharedIndicatorsCount = [...indToCases.values()].filter((s) => s.size > 1).length;

  res.json({
    metrics: {
      totalCases: cases.length,
      criticalCases: cases.filter((c) => c.priority === 'critical').length,
      evidenceCount: evidence.length,
      verifiedEvidenceCount: evidence.filter((e) => e.verificationStatus === 'verified').length,
      pendingFindingsCount: pendingFindings.length,
      openContradictionsCount: contradictions.length,
      sharedIndicatorsCount,
      totalReportedLossInr: cases.reduce((acc, c) => acc + c.reportedLossInr, 0),
      openTasksCount: tasks.length,
      reportsCount: reports.length,
      transactionsCount: transactions.length,
    },
    categoryBreakdown: [...catMap.values()],
    statusBreakdown: [...statusMap.entries()].map(([status, count]) => ({ status, count })),
    priorityCases: cases
      .slice()
      .sort((a, b) => {
        const rank = { critical: 0, high: 1, medium: 2, low: 3 };
        return rank[a.priority] - rank[b.priority];
      })
      .slice(0, 6),
    pendingFindings: pendingFindings.slice(0, 6),
    recentAudit: audit,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

// Cases CRUD
app.get('/api/v1/cases', requireAuth, requirePerm('cases:read'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const q = String(req.query.q ?? '').toLowerCase().trim();
  const status = String(req.query.status ?? '').trim();
  const priority = String(req.query.priority ?? '').trim();

  let list = getAuthorizedCases(user);
  if (status && status !== 'all') list = list.filter((c) => c.status === status);
  if (priority && priority !== 'all') list = list.filter((c) => c.priority === priority);
  if (q) {
    list = list.filter(
      (c) =>
        c.caseNumber.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.complaintSummary.toLowerCase().includes(q) ||
        c.complainantLabel.toLowerCase().includes(q)
    );
  }

  const enriched = list.map((c) => ({
    ...c,
    evidenceCount: db.evidenceItems.filter((e) => e.caseId === c.id).length,
    pendingFindingsCount: db.findings.filter((f) => f.caseId === c.id && f.reviewStatus === 'pending_review').length,
    contradictionsCount: db.contradictions.filter((x) => x.caseId === c.id && x.status === 'open').length,
  }));

  res.json({ cases: enriched, total: enriched.length });
});

app.post('/api/v1/cases', requireAuth, requirePerm('cases:write'), (req: AuthedRequest, res) => {
  const schema = z.object({
    title: z.string().min(4).max(160),
    category: z.string().min(2).max(80),
    priority: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
    reportedLossInr: z.number().min(0).default(0),
    incidentDate: z.string().min(4),
    incidentTimezone: z.string().default('IST (UTC+05:30)'),
    complainantLabel: z.string().min(2).max(120),
    complaintSummary: z.string().min(10).max(5000),
    affectedSystems: z.array(z.string()).default([]),
    campaignTag: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid case fields.', details: parsed.error.flatten() });
  }
  const user = req.user!;
  const db = getDb();
  const nextSeq = String(db.cases.length + 1).padStart(4, '0');
  const now = new Date().toISOString();
  const newCase: CaseRecord = {
    id: `case-${crypto.randomUUID().slice(0, 8)}`,
    caseNumber: `SENTRIX-2026-${nextSeq}`,
    agencyId: user.agencyId,
    sharedWithAgencyIds: [],
    title: parsed.data.title.trim(),
    category: parsed.data.category.trim(),
    priority: parsed.data.priority,
    status: 'open',
    reportedLossInr: parsed.data.reportedLossInr,
    incidentDate: parsed.data.incidentDate,
    incidentTimezone: parsed.data.incidentTimezone,
    complainantLabel: parsed.data.complainantLabel.trim(),
    complaintSummary: parsed.data.complaintSummary.trim(),
    affectedSystems: parsed.data.affectedSystems,
    assignedInvestigatorId: user.id,
    assignedInvestigatorName: user.fullName,
    supervisorName: 'Meera Kulkarni',
    campaignTag: parsed.data.campaignTag?.trim() || undefined,
    isSynthetic: true,
    notes: [],
    createdAt: now,
    updatedAt: now,
  };
  db.cases.unshift(newCase);

  // Extract indicators from complaint summary deterministically
  const extracted = extractIndicatorsFromText(
    newCase.complaintSummary,
    newCase.id,
    newCase.agencyId,
    `complaint-${newCase.id}`,
    'deterministic_parser'
  );
  db.indicators.push(...extracted);

  // Add complaint timeline event
  db.timelineEvents.push({
    id: `tl-${crypto.randomUUID().slice(0, 8)}`,
    caseId: newCase.id,
    agencyId: newCase.agencyId,
    title: 'Complaint registered',
    description: `Case ${newCase.caseNumber} created for ${newCase.complainantLabel}.`,
    originalTimestamp: newCase.incidentDate,
    originalTimezone: newCase.incidentTimezone,
    timezoneKnown: !/unknown/i.test(newCase.incidentTimezone),
    normalizedUtc: new Date(parsed.data.incidentDate).toString() === 'Invalid Date' ? now : new Date(parsed.data.incidentDate).toISOString(),
    sourceType: 'complaint',
    verificationStatus: 'reported',
  });

  // Run initial deterministic gap check
  db.contradictions.push(...detectCaseContradictions(newCase, [], 0));

  saveDb();
  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'case.created',
    resourceType: 'case',
    resourceId: newCase.caseNumber,
    outcome: 'success',
    details: `Registered synthetic case ${newCase.caseNumber}: ${newCase.title}`,
    ipAddress: req.ip || 'unknown',
  });

  return res.status(201).json({ caseRecord: newCase, extractedIndicators: extracted.length });
});

app.get('/api/v1/cases/:id', requireAuth, requirePerm('cases:read'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const c = db.cases.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Case not found.' });
  if (!canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    appendAudit({
      agencyId: user.agencyId,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'case.cross_agency_denied',
      resourceType: 'case',
      resourceId: req.params.id,
      outcome: 'denied',
      details: 'Blocked unauthorized cross-agency case read.',
      ipAddress: req.ip || 'unknown',
    });
    return res.status(403).json({ error: 'Cross-agency access denied.' });
  }

  const ctx = buildAgentContext(c);
  const runs = db.agentRuns.filter((r) => r.caseId === c.id && r.agencyId === c.agencyId);
  const findings = db.findings.filter((f) => f.caseId === c.id && f.agencyId === c.agencyId);
  const tasks = db.tasks.filter((t) => t.caseId === c.id && t.agencyId === c.agencyId);
  const legalRequests = db.legalRequests.filter((l) => l.caseId === c.id && l.agencyId === c.agencyId);
  const reports = db.reports.filter((r) => r.caseId === c.id && r.agencyId === c.agencyId);

  res.json({
    caseRecord: c,
    evidence: ctx.evidence,
    indicators: ctx.indicators,
    transactions: ctx.transactions,
    threatIntel: ctx.threatIntel,
    timeline: ctx.timeline,
    contradictions: ctx.contradictions,
    crossCaseOverlaps: ctx.crossCaseOverlaps,
    agentRuns: runs,
    findings,
    tasks,
    legalRequests,
    reports,
  });
});

app.patch('/api/v1/cases/:id', requireAuth, requirePerm('cases:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const c = db.cases.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Case not found.' });
  if (!canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    return res.status(403).json({ error: 'Cross-agency access denied.' });
  }
  const schema = z.object({
    status: z.enum(['open', 'triage', 'under_investigation', 'pending_review', 'report_draft', 'approved', 'closed']).optional(),
    priority: z.enum(['critical', 'high', 'medium', 'low']).optional(),
    assignedInvestigatorName: z.string().min(2).max(80).optional(),
    campaignTag: z.string().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid case update.' });
  if (parsed.data.status) c.status = parsed.data.status;
  if (parsed.data.priority) c.priority = parsed.data.priority;
  if (parsed.data.assignedInvestigatorName) c.assignedInvestigatorName = parsed.data.assignedInvestigatorName;
  if (parsed.data.campaignTag !== undefined) c.campaignTag = parsed.data.campaignTag;
  c.updatedAt = new Date().toISOString();
  saveDb();

  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'case.updated',
    resourceType: 'case',
    resourceId: c.caseNumber,
    outcome: 'success',
    details: `Updated case metadata (${Object.keys(parsed.data).join(', ')}).`,
    ipAddress: req.ip || 'unknown',
  });
  res.json({ caseRecord: c });
});

app.post('/api/v1/cases/:id/notes', requireAuth, requirePerm('cases:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const c = db.cases.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Case not found.' });
  if (!canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) return res.status(403).json({ error: 'Cross-agency access denied.' });
  const content = String(req.body?.content ?? '').trim();
  if (content.length < 3) return res.status(400).json({ error: 'Note text is too short.' });
  const note = {
    id: `note-${crypto.randomUUID().slice(0, 8)}`,
    authorId: user.id,
    authorName: user.fullName,
    content,
    createdAt: new Date().toISOString(),
  };
  c.notes.unshift(note);
  c.updatedAt = note.createdAt;
  saveDb();
  res.status(201).json({ note });
});

// Evidence Vault Routes
app.get('/api/v1/evidence', requireAuth, requirePerm('evidence:read'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const authorizedIds = new Set(getAuthorizedCases(user).map((c) => c.id));
  const q = String(req.query.q ?? '').toLowerCase().trim();
  const category = String(req.query.category ?? '').trim();

  let list = db.evidenceItems.filter((e) => authorizedIds.has(e.caseId));
  if (category && category !== 'all') list = list.filter((e) => e.category === category);
  if (q) {
    list = list.filter(
      (e) =>
        e.evidenceCode.toLowerCase().includes(q) ||
        e.fileName.toLowerCase().includes(q) ||
        e.sha256Original.toLowerCase().includes(q) ||
        e.sourceLabel.toLowerCase().includes(q)
    );
  }
  const withCase = list.map((e) => ({
    ...e,
    caseNumber: db.cases.find((c) => c.id === e.caseId)?.caseNumber ?? e.caseId,
  }));
  res.json({ evidence: withCase });
});

app.post('/api/v1/cases/:id/evidence', requireAuth, requirePerm('evidence:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const c = db.cases.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Case not found.' });
  if (!canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) return res.status(403).json({ error: 'Cross-agency access denied.' });

  const schema = z.object({
    fileName: z.string().min(1).max(200),
    mimeType: z.string().min(1).max(100),
    base64Data: z.string().min(1),
    category: z.enum(['screenshot', 'email', 'document', 'financial_csv', 'log_json', 'text_note', 'audio']).default('document'),
    sourceLabel: z.string().min(2).max(120).default('Investigator Upload'),
    description: z.string().max(1000).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid upload payload.' });
  }

  const safeBaseName = path.basename(parsed.data.fileName);
  const ext = path.extname(safeBaseName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return res.status(400).json({
      error: `Unsupported file extension "${ext}". Allowed: ${[...ALLOWED_EXTENSIONS].join(', ')}`,
    });
  }

  const buffer = Buffer.from(parsed.data.base64Data, 'base64');
  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return res.status(413).json({ error: 'File exceeds maximum allowed size of 10 MB.' });
  }

  const sigCheck = verifyMagicBytes(ext, buffer);
  const sha256 = computeSha256(buffer);
  const evId = `ev-${crypto.randomUUID().slice(0, 8)}`;
  const storedFileName = `${evId}${ext}`;
  const targetPath = safeResolveOriginal(storedFileName);
  if (!targetPath) {
    return res.status(400).json({ error: 'Invalid storage filename.' });
  }
  fs.writeFileSync(targetPath, buffer);

  const now = new Date().toISOString();
  const evCode = `EV-2026-${String(db.evidenceItems.length + 1).padStart(4, '0')}`;
  let extractedText: string | undefined;
  let parsedHeaders: Record<string, string> | undefined;
  let extractionMethod: string | undefined;

  if (sigCheck.valid && (ext === '.txt' || ext === '.csv' || ext === '.eml' || ext === '.json')) {
    const rawText = buffer.toString('utf8');
    extractedText = rawText;
    if (ext === '.eml') {
      const parsedEml = parseEmlContent(rawText);
      parsedHeaders = parsedEml.headers;
      extractionMethod = 'EML Header & Body Parser';
    } else if (ext === '.csv') {
      extractionMethod = 'Structured CSV Parser';
      const csvRes = parseTransactionsCsv(rawText, c.id, c.agencyId, evId);
      db.transactions.push(...csvRes.transactions);
    } else if (ext === '.json') {
      extractionMethod = 'JSON Forensic Parser';
    } else {
      extractionMethod = 'Deterministic Text Extractor';
    }
  }

  const item: EvidenceItem = {
    id: evId,
    evidenceCode: evCode,
    caseId: c.id,
    agencyId: c.agencyId,
    fileName: safeBaseName,
    storedFileName,
    mimeType: parsed.data.mimeType,
    extension: ext,
    sizeBytes: buffer.length,
    category: parsed.data.category,
    sha256Original: sha256,
    sha256LastVerified: sha256,
    verificationStatus: sigCheck.valid ? 'verified' : 'quarantined',
    lastVerifiedAt: now,
    version: 1,
    sourceLabel: parsed.data.sourceLabel,
    description: parsed.data.description,
    uploadedById: user.id,
    uploadedByName: user.fullName,
    uploadedAt: now,
    extractedText,
    extractionMethod,
    extractionTimestamp: extractedText ? now : undefined,
    parsedHeaders,
    quarantineReason: sigCheck.valid ? undefined : sigCheck.reason,
    isSynthetic: true,
  };

  db.evidenceItems.unshift(item);
  appendCustodyEvent(
    item,
    sigCheck.valid ? 'stored_original' : 'quarantined',
    user.fullName,
    user.role,
    sigCheck.valid
      ? `Original preserved (${buffer.length} bytes). SHA-256: ${sha256.slice(0, 16)}...`
      : `Quarantined due to signature check: ${sigCheck.reason}`,
    sha256
  );

  // Extract indicators deterministically if text was read
  let indicatorCount = 0;
  if (extractedText && sigCheck.valid) {
    const inds = extractIndicatorsFromText(
      extractedText,
      c.id,
      c.agencyId,
      evId,
      ext === '.eml' ? 'email_header' : ext === '.csv' ? 'csv_import' : 'deterministic_parser'
    );
    db.indicators.push(...inds);
    indicatorCount = inds.length;
    for (const ind of inds) {
      if (ind.type === 'url' || ind.type === 'domain' || ind.type === 'ip') {
        if (!db.threatIntel.some((t) => t.normalizedValue === ind.normalizedValue && t.caseId === c.id)) {
          db.threatIntel.push(evaluateThreatIndicator(ind.rawValue, c.agencyId, c.id));
        }
      }
    }
  }

  // Add timeline event
  db.timelineEvents.push({
    id: `tl-${crypto.randomUUID().slice(0, 8)}`,
    caseId: c.id,
    agencyId: c.agencyId,
    title: `Evidence ${evCode} preserved`,
    description: `${safeBaseName} uploaded and hashed (${sha256.slice(0, 12)}...).`,
    originalTimestamp: now,
    originalTimezone: 'UTC',
    timezoneKnown: true,
    normalizedUtc: now,
    sourceType: 'evidence_upload',
    evidenceId: evId,
    verificationStatus: sigCheck.valid ? 'system' : 'conflict',
  });

  saveDb();
  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: sigCheck.valid ? 'evidence.upload' : 'evidence.quarantined',
    resourceType: 'evidence',
    resourceId: evCode,
    outcome: sigCheck.valid ? 'success' : 'warning',
    details: `Uploaded ${safeBaseName} (${indicatorCount} indicators extracted).`,
    ipAddress: req.ip || 'unknown',
  });

  return res.status(201).json({ evidence: item, indicatorCount });
});

app.get('/api/v1/evidence/:id', requireAuth, requirePerm('evidence:read'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const item = db.evidenceItems.find((e) => e.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Evidence item not found.' });
  const c = db.cases.find((x) => x.id === item.caseId);
  if (!c || !canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const custody = db.custodyEvents
    .filter((ev) => ev.evidenceId === item.id)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const indicators = db.indicators.filter((i) => i.evidenceId === item.id);
  res.json({ evidence: item, caseRecord: c, custody, indicators });
});

app.get('/api/v1/evidence/:id/file', requireAuth, requirePerm('evidence:read'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const item = db.evidenceItems.find((e) => e.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Evidence item not found.' });
  const c = db.cases.find((x) => x.id === item.caseId);
  if (!c || !canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const resolved = safeResolveOriginal(item.storedFileName);
  if (!resolved || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'Original file missing from vault storage.' });
  }
  if (req.query.download === '1') {
    appendCustodyEvent(item, 'downloaded', user.fullName, user.role, 'Controlled evidence download recorded.', item.sha256Original);
    appendAudit({
      agencyId: user.agencyId,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      action: 'evidence.download',
      resourceType: 'evidence',
      resourceId: item.evidenceCode,
      outcome: 'success',
      details: `Downloaded preserved original ${item.fileName}.`,
      ipAddress: req.ip || 'unknown',
    });
    res.setHeader('Content-Disposition', `attachment; filename="${item.fileName.replace(/["\r\n]/g, '')}"`);
  }
  res.setHeader('Content-Type', item.mimeType || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.sendFile(resolved);
});

app.post('/api/v1/evidence/:id/verify', requireAuth, requirePerm('evidence:read'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const item = db.evidenceItems.find((e) => e.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Evidence item not found.' });
  const c = db.cases.find((x) => x.id === item.caseId);
  if (!c || !canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const resolved = safeResolveOriginal(item.storedFileName);
  if (!resolved || !fs.existsSync(resolved)) {
    item.verificationStatus = 'mismatch';
    saveDb();
    return res.status(404).json({ error: 'Stored original file not found on disk.', matched: false });
  }
  const actualHash = computeSha256(fs.readFileSync(resolved));
  const matched = actualHash === item.sha256Original;
  item.sha256LastVerified = actualHash;
  item.lastVerifiedAt = new Date().toISOString();
  item.verificationStatus = matched ? 'verified' : 'mismatch';
  appendCustodyEvent(
    item,
    matched ? 'verified' : 'integrity_mismatch',
    user.fullName,
    user.role,
    matched
      ? `Integrity verified. Live SHA-256 matches original (${actualHash.slice(0, 16)}...).`
      : `ALERT: Hash mismatch detected! Expected ${item.sha256Original.slice(0, 16)}..., got ${actualHash.slice(0, 16)}...`,
    actualHash
  );
  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: matched ? 'evidence.verify_ok' : 'evidence.verify_mismatch',
    resourceType: 'evidence',
    resourceId: item.evidenceCode,
    outcome: matched ? 'success' : 'error',
    details: matched ? 'SHA-256 matched preserved original.' : 'SHA-256 mismatch detected.',
    ipAddress: req.ip || 'unknown',
  });
  saveDb();
  res.json({ matched, expectedHash: item.sha256Original, actualHash, verificationStatus: item.verificationStatus });
});

app.post('/api/v1/evidence/:id/extract', requireAuth, requirePerm('evidence:write'), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const item = db.evidenceItems.find((e) => e.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Evidence item not found.' });
  const c = db.cases.find((x) => x.id === item.caseId);
  if (!c || !canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  const resolved = safeResolveOriginal(item.storedFileName);
  if (!resolved || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'Original file missing from vault storage.' });
  }

  try {
    let text = '';
    let method = 'Deterministic Forensic Parser';
    if (['.png', '.jpg', '.jpeg', '.pdf'].includes(item.extension)) {
      const ocr = await extractOcrWithGemini(resolved, item.mimeType, item.fileName);
      text = ocr.extractedText + (ocr.observations.length ? `\n\n--- Forensic Observations ---\n${ocr.observations.map((o) => `- ${o}`).join('\n')}` : '');
      method = `Gemini Multimodal OCR (${SENTRIX_AI_MODEL})`;
    } else {
      text = fs.readFileSync(resolved, 'utf8');
      if (item.extension === '.eml') {
        item.parsedHeaders = parseEmlContent(text).headers;
        method = 'EML Header & Body Parser';
      }
    }

    item.extractedText = text;
    item.extractionMethod = method;
    item.extractionTimestamp = new Date().toISOString();

    const newInds = extractIndicatorsFromText(
      text,
      c.id,
      c.agencyId,
      item.id,
      ['.png', '.jpg', '.jpeg', '.pdf'].includes(item.extension) ? 'ocr_gemini' : 'deterministic_parser'
    );
    let added = 0;
    for (const ni of newInds) {
      if (!db.indicators.some((e) => e.evidenceId === item.id && e.type === ni.type && e.normalizedValue === ni.normalizedValue)) {
        db.indicators.push(ni);
        added++;
      }
    }
    appendCustodyEvent(item, 'extracted', user.fullName, user.role, `Extraction completed via ${method} (${added} new indicators).`, item.sha256Original);
    saveDb();
    return res.json({ evidence: item, newIndicatorsCount: added, method });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Extraction failed.',
    });
  }
});

// Multi-Agent AI Investigation Routes
app.get('/api/v1/agents', requireAuth, (_req, res) => {
  res.json({
    agents: AGENT_CATALOG,
    model: SENTRIX_AI_MODEL,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

app.get('/api/v1/investigations', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const caseIds = new Set(getAuthorizedCases(user).map((c) => c.id));
  const runs = db.agentRuns
    .filter((r) => caseIds.has(r.caseId))
    .slice()
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const findings = db.findings
    .filter((f) => caseIds.has(f.caseId))
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ runs, findings, agents: AGENT_CATALOG });
});

app.post('/api/v1/cases/:id/investigate', requireAuth, requirePerm('agents:run'), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const c = db.cases.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Case not found.' });
  if (!canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    return res.status(403).json({ error: 'Cross-agency access denied.' });
  }

  const schema = z.object({
    agentIds: z.array(z.string()).min(1).max(10).optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  const validIds = new Set(AGENT_CATALOG.map((a) => a.id));
  const selectedIds: AgentId[] = parsed.success && parsed.data.agentIds
    ? (parsed.data.agentIds.filter((id) => validIds.has(id as AgentId)) as AgentId[])
    : ['intake_agent', 'triage_agent', 'evidence_agent', 'correlation_agent', 'contradiction_agent'];

  if (selectedIds.length === 0) {
    return res.status(400).json({ error: 'No valid agent IDs supplied.' });
  }

  const investigationId = `inv-${crypto.randomUUID().slice(0, 8)}`;
  const ctx = buildAgentContext(c);
  const completedRuns = [];
  const createdFindings = [];
  const errors = [];

  for (const agentId of selectedIds) {
    const meta = AGENT_CATALOG.find((a) => a.id === agentId)!;
    const startedAt = new Date().toISOString();
    const startMs = Date.now();
    const runId = `run-${crypto.randomUUID().slice(0, 8)}`;

    try {
      const output = await runSpecializedAgent(agentId, ctx);
      const durationMs = Date.now() - startMs;
      const runRecord = {
        id: runId,
        investigationId,
        caseId: c.id,
        agencyId: c.agencyId,
        agentId,
        agentName: meta.name,
        status: 'completed' as const,
        modelUsed: SENTRIX_AI_MODEL,
        startedAt,
        completedAt: new Date().toISOString(),
        durationMs,
        findingsCount: output.findings.length,
        limitations: output.limitations,
        nextStepSuggestions: output.next_step_suggestions,
        rawStructuredJson: output as unknown as Record<string, unknown>,
        triggeredByName: user.fullName,
      };
      db.agentRuns.unshift(runRecord);
      completedRuns.push(runRecord);

      for (const f of output.findings) {
        const finding = {
          id: `fnd-${crypto.randomUUID().slice(0, 8)}`,
          runId,
          agentId,
          caseId: c.id,
          agencyId: c.agencyId,
          finding: f.finding,
          evidenceId: f.evidence_id,
          sourceLocation: f.source_location,
          confidence: f.confidence,
          confidenceType: f.confidence_type,
          classification: f.classification,
          requiresReview: true,
          reviewStatus: 'pending_review' as const,
          createdAt: new Date().toISOString(),
        };
        db.findings.unshift(finding);
        createdFindings.push(finding);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent execution error.';
      const failRun = {
        id: runId,
        investigationId,
        caseId: c.id,
        agencyId: c.agencyId,
        agentId,
        agentName: meta.name,
        status: 'failed' as const,
        modelUsed: SENTRIX_AI_MODEL,
        startedAt,
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startMs,
        findingsCount: 0,
        limitations: [],
        nextStepSuggestions: [],
        errorMessage: msg,
        triggeredByName: user.fullName,
      };
      db.agentRuns.unshift(failRun);
      errors.push({ agentId, error: msg });
    }
  }

  c.status = completedRuns.length > 0 ? 'pending_review' : c.status;
  c.updatedAt = new Date().toISOString();
  saveDb();

  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'agents.investigate',
    resourceType: 'case',
    resourceId: c.caseNumber,
    outcome: errors.length === 0 ? 'success' : completedRuns.length > 0 ? 'warning' : 'error',
    details: `Executed ${selectedIds.length} agent(s): ${completedRuns.length} completed, ${errors.length} failed.`,
    ipAddress: req.ip || 'unknown',
  });

  if (completedRuns.length === 0 && errors.length > 0) {
    return res.status(502).json({
      error: errors[0].error,
      runs: completedRuns,
      errors,
    });
  }

  return res.json({
    investigationId,
    runs: completedRuns,
    findings: createdFindings,
    errors,
  });
});

// Finding review (human-in-the-loop)
app.post('/api/v1/findings/:id/review', requireAuth, requirePerm('findings:review'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const f = db.findings.find((x) => x.id === req.params.id);
  if (!f) return res.status(404).json({ error: 'Finding not found.' });
  if (f.agencyId !== user.agencyId) return res.status(403).json({ error: 'Cross-agency access denied.' });

  const schema = z.object({
    reviewStatus: z.enum(['approved', 'rejected', 'needs_verification']),
    reviewNote: z.string().max(1000).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid review decision.' });

  f.reviewStatus = parsed.data.reviewStatus;
  f.reviewNote = parsed.data.reviewNote.trim();
  f.reviewerName = user.fullName;
  f.reviewedAt = new Date().toISOString();
  saveDb();

  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: `finding.${parsed.data.reviewStatus}`,
    resourceType: 'finding',
    resourceId: f.id,
    outcome: 'success',
    details: `Marked finding in case ${f.caseId} as ${parsed.data.reviewStatus}.`,
    ipAddress: req.ip || 'unknown',
  });
  res.json({ finding: f });
});

// Intelligence: Graph
app.get('/api/v1/intelligence/graph', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const caseIdFilter = String(req.query.caseId ?? '').trim();
  const hideUnverified = req.query.hideUnverified === '1';

  let nodes = db.entityNodes.filter((n) => n.agencyId === user.agencyId);
  let edges = db.entityEdges.filter((e) => e.agencyId === user.agencyId);

  if (hideUnverified) {
    edges = edges.filter((e) => e.reviewStatus === 'approved' || e.confidenceType === 'investigator_confirmed');
  }
  if (caseIdFilter && caseIdFilter !== 'all') {
    const matchedEdges = edges.filter((e) => e.caseIds.includes(caseIdFilter));
    const connectedIds = new Set<string>();
    for (const e of matchedEdges) {
      connectedIds.add(e.sourceId);
      connectedIds.add(e.targetId);
    }
    edges = matchedEdges;
    nodes = nodes.filter((n) => n.caseIds.includes(caseIdFilter) || connectedIds.has(n.id));
  }
  res.json({ nodes, edges });
});

// Intelligence: Timeline
app.get('/api/v1/intelligence/timeline', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const authorizedIds = new Set(getAuthorizedCases(user).map((c) => c.id));
  const caseIdFilter = String(req.query.caseId ?? '').trim();
  const sourceType = String(req.query.sourceType ?? '').trim();

  let events = db.timelineEvents.filter((t) => authorizedIds.has(t.caseId));
  if (caseIdFilter && caseIdFilter !== 'all') events = events.filter((t) => t.caseId === caseIdFilter);
  if (sourceType && sourceType !== 'all') events = events.filter((t) => t.sourceType === sourceType);
  events.sort((a, b) => a.normalizedUtc.localeCompare(b.normalizedUtc));

  const enriched = events.map((ev) => ({
    ...ev,
    caseNumber: db.cases.find((c) => c.id === ev.caseId)?.caseNumber ?? ev.caseId,
    evidenceCode: ev.evidenceId ? db.evidenceItems.find((e) => e.id === ev.evidenceId)?.evidenceCode : undefined,
  }));
  res.json({ events: enriched });
});

// Intelligence: Financial
app.get('/api/v1/intelligence/financial', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const authorizedIds = new Set(getAuthorizedCases(user).map((c) => c.id));
  const caseIdFilter = String(req.query.caseId ?? '').trim();

  let txns = db.transactions.filter((t) => authorizedIds.has(t.caseId));
  if (caseIdFilter && caseIdFilter !== 'all') txns = txns.filter((t) => t.caseId === caseIdFilter);

  const benMap = new Map<string, { identifier: string; count: number; totalInr: number; cases: Set<string> }>();
  const utrCounts = new Map<string, number>();
  for (const t of txns) {
    const key = t.beneficiaryUpi || t.beneficiaryAccount;
    const cur = benMap.get(key) ?? { identifier: key, count: 0, totalInr: 0, cases: new Set() };
    cur.count++;
    cur.totalInr += t.amountInr;
    cur.cases.add(t.caseId);
    benMap.set(key, cur);
    utrCounts.set(t.utrReference, (utrCounts.get(t.utrReference) ?? 0) + 1);
  }

  const channelMap = new Map<string, number>();
  for (const t of txns) {
    channelMap.set(t.channel, (channelMap.get(t.channel) ?? 0) + t.amountInr);
  }

  res.json({
    transactions: txns.map((t) => ({
      ...t,
      caseNumber: db.cases.find((c) => c.id === t.caseId)?.caseNumber ?? t.caseId,
    })),
    summary: {
      totalAmountInr: txns.reduce((acc, t) => acc + t.amountInr, 0),
      totalTransactions: txns.length,
      duplicateUtrCount: [...utrCounts.values()].filter((v) => v > 1).length,
      repeatedBeneficiariesCount: [...benMap.values()].filter((b) => b.count > 1).length,
    },
    beneficiaries: [...benMap.values()]
      .map((b) => ({ identifier: b.identifier, count: b.count, totalInr: b.totalInr, caseCount: b.cases.size }))
      .sort((a, b) => b.totalInr - a.totalInr),
    channels: [...channelMap.entries()].map(([channel, amountInr]) => ({ channel, amountInr })),
  });
});

app.post('/api/v1/cases/:id/transactions/import', requireAuth, requirePerm('evidence:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const c = db.cases.find((x) => x.id === req.params.id);
  if (!c || !canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    return res.status(403).json({ error: 'Case not found or access denied.' });
  }
  const csvText = String(req.body?.csvText ?? '');
  if (!csvText.trim()) return res.status(400).json({ error: 'CSV content is empty.' });

  const fileName = String(req.body?.fileName ?? 'manual_import.csv').replace(/[^\w.-]/g, '_');
  const buf = Buffer.from(csvText, 'utf8');
  const sha = computeSha256(buf);
  const evId = `ev-${crypto.randomUUID().slice(0, 8)}`;
  const storedFileName = `${evId}.csv`;
  const targetPath = safeResolveOriginal(storedFileName);
  if (targetPath) fs.writeFileSync(targetPath, buf);

  const evItem: EvidenceItem = {
    id: evId,
    evidenceCode: `EV-2026-${String(db.evidenceItems.length + 1).padStart(4, '0')}`,
    caseId: c.id,
    agencyId: c.agencyId,
    fileName,
    storedFileName,
    mimeType: 'text/csv',
    extension: '.csv',
    sizeBytes: buf.length,
    category: 'financial_csv',
    sha256Original: sha,
    sha256LastVerified: sha,
    verificationStatus: 'verified',
    lastVerifiedAt: new Date().toISOString(),
    version: 1,
    sourceLabel: 'Financial Module CSV Import',
    description: 'Uploaded synthetic financial statement CSV with field mapping.',
    uploadedById: user.id,
    uploadedByName: user.fullName,
    uploadedAt: new Date().toISOString(),
    extractedText: csvText,
    extractionMethod: 'Structured CSV Parser',
    extractionTimestamp: new Date().toISOString(),
    isSynthetic: true,
  };
  db.evidenceItems.unshift(evItem);
  const parsed = parseTransactionsCsv(csvText, c.id, c.agencyId, evId, req.body?.columnMap);
  db.transactions.push(...parsed.transactions);
  db.contradictions.push(...detectCaseContradictions(c, parsed.transactions, db.evidenceItems.filter((e) => e.caseId === c.id).length));
  saveDb();

  appendCustodyEvent(evItem, 'stored_original', user.fullName, user.role, `CSV imported with ${parsed.transactions.length} rows.`, sha);
  res.status(201).json({
    importedCount: parsed.transactions.length,
    duplicateCount: parsed.duplicateCount,
    repeatedBeneficiaries: parsed.repeatedBeneficiaries,
    evidenceCode: evItem.evidenceCode,
  });
});

// Intelligence: Threat Intel
app.get('/api/v1/intelligence/threat', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const records = db.threatIntel
    .filter((t) => t.agencyId === user.agencyId)
    .slice()
    .sort((a, b) => b.lookedUpAt.localeCompare(a.lookedUpAt));
  res.json({
    records: records.map((r) => ({
      ...r,
      caseNumber: r.caseId ? db.cases.find((c) => c.id === r.caseId)?.caseNumber : undefined,
    })),
    providerStatus: {
      localCatalog: 'Active (Synthetic Pattern Rules)',
      externalFeeds: 'Not Connected (Requires Approved Agency Key)',
    },
  });
});

app.post('/api/v1/intelligence/threat/analyze', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const indicator = String(req.body?.indicator ?? '').trim();
  const caseId = req.body?.caseId ? String(req.body.caseId) : undefined;
  if (indicator.length < 3 || indicator.length > 500) {
    return res.status(400).json({ error: 'Provide a valid URL, domain, or IP indicator.' });
  }
  const rec = evaluateThreatIndicator(indicator, user.agencyId, caseId);
  db.threatIntel.unshift(rec);
  saveDb();
  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'threat.analyze',
    resourceType: 'indicator',
    resourceId: rec.defangedValue,
    outcome: 'success',
    details: 'Evaluated indicator against local synthetic pattern catalog.',
    ipAddress: req.ip || 'unknown',
  });
  res.status(201).json({ record: rec });
});

// Intelligence: Cross-Case
app.get('/api/v1/intelligence/cross-case', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const authorizedCases = getAuthorizedCases(user);
  const authorizedIds = new Set(authorizedCases.map((c) => c.id));
  const map = new Map<string, { type: string; value: string; caseIds: Set<string>; evidenceIds: Set<string> }>();

  for (const ind of db.indicators.filter((i) => authorizedIds.has(i.caseId))) {
    const key = `${ind.type}:${ind.normalizedValue}`;
    if (!map.has(key)) {
      map.set(key, { type: ind.type, value: ind.normalizedValue, caseIds: new Set(), evidenceIds: new Set() });
    }
    const entry = map.get(key)!;
    entry.caseIds.add(ind.caseId);
    entry.evidenceIds.add(ind.evidenceId);
  }

  const matches = [...map.values()]
    .filter((m) => m.caseIds.size >= 2)
    .map((m) => ({
      type: m.type,
      indicator: m.value,
      caseCount: m.caseIds.size,
      cases: [...m.caseIds].map((id) => {
        const c = db.cases.find((x) => x.id === id);
        return { id, caseNumber: c?.caseNumber ?? id, title: c?.title ?? '', priority: c?.priority ?? 'medium' };
      }),
      evidenceIds: [...m.evidenceIds],
      explanation: `Normalized ${m.type} indicator repeats across ${m.caseIds.size} authorized case(s) within your agency. Shared indicators require human corroboration.`,
    }))
    .sort((a, b) => b.caseCount - a.caseCount);

  res.json({ matches, isolatedAgencyCount: db.agencies.length - 1 });
});

// Intelligence: Scam Campaign Discovery
app.get('/api/v1/intelligence/campaigns', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const cases = getAuthorizedCases(user);
  const groups = new Map<string, CaseRecord[]>();
  for (const c of cases) {
    const tag = c.campaignTag || 'UNCLUSTERED';
    if (!groups.has(tag)) groups.set(tag, []);
    groups.get(tag)!.push(c);
  }

  const clusters = [...groups.entries()]
    .filter(([tag]) => tag !== 'UNCLUSTERED')
    .map(([tag, list]) => {
      let maxSim = 0;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          maxSim = Math.max(maxSim, computeTextSimilarity(list[i].complaintSummary, list[j].complaintSummary));
        }
      }
      return {
        campaignId: tag,
        caseCount: list.length,
        totalReportedLossInr: list.reduce((a, b) => a + b.reportedLossInr, 0),
        templateSimilarity: Math.max(0.42, maxSim),
        cases: list.map((c) => ({
          id: c.id,
          caseNumber: c.caseNumber,
          title: c.title,
          incidentDate: c.incidentDate,
          reportedLossInr: c.reportedLossInr,
        })),
        explanation: `Clustered by repeated campaign tag and lexical narrative overlap (${list.length} authorized synthetic cases).`,
      };
    });

  res.json({ clusters });
});

// Intelligence: Digital Communication Analysis
app.get('/api/v1/intelligence/communications', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const authorizedIds = new Set(getAuthorizedCases(user).map((c) => c.id));
  const emailEvidence = db.evidenceItems.filter(
    (e) => authorizedIds.has(e.caseId) && (e.extension === '.eml' || e.category === 'email')
  );
  const records = emailEvidence.map((e) => {
    const parsed = parseEmlContent(e.extractedText ?? '');
    return {
      id: e.id,
      evidenceCode: e.evidenceCode,
      caseId: e.caseId,
      caseNumber: db.cases.find((c) => c.id === e.caseId)?.caseNumber ?? e.caseId,
      fileName: e.fileName,
      headers: e.parsedHeaders ?? parsed.headers,
      body: parsed.body || e.extractedText || '',
      indicators: db.indicators.filter((i) => i.evidenceId === e.id),
      sha256Original: e.sha256Original,
    };
  });
  res.json({ communications: records });
});

// Reports & Exports
app.get('/api/v1/reports', requireAuth, requirePerm('reports:read'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const authorizedIds = new Set(getAuthorizedCases(user).map((c) => c.id));
  const reports = db.reports
    .filter((r) => authorizedIds.has(r.caseId))
    .map((r) => ({
      ...r,
      caseNumber: db.cases.find((c) => c.id === r.caseId)?.caseNumber ?? r.caseId,
    }));
  res.json({ reports });
});

app.post('/api/v1/cases/:id/reports', requireAuth, requirePerm('reports:write'), async (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const c = db.cases.find((x) => x.id === req.params.id);
  if (!c || !canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) {
    return res.status(403).json({ error: 'Case not found or access denied.' });
  }
  const ctx = buildAgentContext(c);
  const caseFindings = db.findings.filter((f) => f.caseId === c.id && f.agencyId === c.agencyId);
  const useAi = req.body?.useAi === true;

  let aiSummary: {
    executiveSummary: string;
    investigationScope: string;
    financialSummary: string;
    threatIntelSummary: string;
    missingEvidenceGaps: string[];
    limitations: string[];
  } | null = null;

  if (useAi) {
    try {
      aiSummary = await generateStructuredReportDraft(ctx);
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'AI report generation failed.',
      });
    }
  }

  const now = new Date().toISOString();
  const reportCode = `RPT-2026-${String(db.reports.length + 1).padStart(4, '0')}`;
  const report: ReportRecord = {
    id: `rep-${crypto.randomUUID().slice(0, 8)}`,
    reportCode,
    caseId: c.id,
    agencyId: c.agencyId,
    title: `Investigation Intelligence Draft — ${c.caseNumber}`,
    status: 'draft',
    version: 1,
    versions: [
      {
        version: 1,
        generatedAt: now,
        generatedByName: user.fullName,
        changeNote: useAi ? `Draft synthesized via ${SENTRIX_AI_MODEL}` : 'Deterministic evidence register draft created.',
        summary: `${ctx.evidence.length} evidence items, ${caseFindings.length} findings, ${ctx.contradictions.length} contradictions.`,
      },
    ],
    modelUsed: useAi ? SENTRIX_AI_MODEL : 'deterministic-report-assembler',
    executiveSummary:
      aiSummary?.executiveSummary ??
      `Preliminary draft summarizing synthetic case ${c.caseNumber} (${c.title}). Preserves ${ctx.evidence.length} evidence item(s), ${ctx.indicators.length} extracted indicator(s), and ${ctx.timeline.length} timeline event(s). Requires authorized human review before export.`,
    investigationScope:
      aiSummary?.investigationScope ??
      `Review of preserved digital artifacts, supplied financial records, and authorized agency-scoped indicator overlaps for ${c.caseNumber}.`,
    reportedClaims: [c.complaintSummary],
    observedEvidenceSummary: ctx.evidence.map(
      (e) => `${e.evidenceCode} (${e.fileName}): SHA-256 ${e.sha256Original.slice(0, 16)}... [${e.verificationStatus}]`
    ),
    deterministicResultsSummary: [
      `${ctx.indicators.length} normalized indicators extracted via deterministic parsers.`,
      `${ctx.crossCaseOverlaps.length} cross-case indicator overlaps detected within agency scope.`,
    ],
    aiHypothesesSummary: caseFindings
      .filter((f) => f.classification === 'unverified_hypothesis' || f.reviewStatus !== 'approved')
      .map((f) => `[${f.agentId}] ${f.finding} (Source: ${f.evidenceId})`),
    investigatorConfirmedFindings: caseFindings
      .filter((f) => f.reviewStatus === 'approved')
      .map((f) => `${f.finding} — Approved by ${f.reviewerName ?? user.fullName}`),
    financialSummary:
      aiSummary?.financialSummary ??
      `${ctx.transactions.length} supplied transaction row(s) totaling INR ${ctx.transactions.reduce((a, b) => a + b.amountInr, 0).toLocaleString('en-IN')}. No live banking system access was performed.`,
    threatIntelSummary:
      aiSummary?.threatIntelSummary ??
      `${ctx.threatIntel.length} indicator(s) evaluated against local synthetic watch-list. External threat feeds are not connected.`,
    contradictionsSummary: ctx.contradictions.map((x) => `${x.title}: ${x.description}`),
    missingEvidenceGaps:
      aiSummary?.missingEvidenceGaps ??
      ctx.contradictions.filter((x) => x.type === 'evidence_gap').map((x) => x.verificationQuestion),
    limitations:
      aiSummary?.limitations ?? [
        'All case records are synthetic demonstration data.',
        'Shared digital indicators do not prove real-world identity or common operator.',
        'AI drafts are investigation assistance artifacts and not certified legal findings.',
      ],
    investigatorComments: '',
    createdAt: now,
    updatedAt: now,
  };

  db.reports.unshift(report);
  saveDb();
  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'report.created',
    resourceType: 'report',
    resourceId: reportCode,
    outcome: 'success',
    details: `Generated report draft ${reportCode} for ${c.caseNumber}.`,
    ipAddress: req.ip || 'unknown',
  });
  res.status(201).json({ report });
});

app.patch('/api/v1/reports/:id', requireAuth, requirePerm('reports:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const report = db.reports.find((r) => r.id === req.params.id);
  if (!report || report.agencyId !== user.agencyId) return res.status(404).json({ error: 'Report not found.' });

  if (typeof req.body?.investigatorComments === 'string') {
    report.investigatorComments = req.body.investigatorComments;
  }
  if (req.body?.status === 'approved_for_export') {
    if (!hasPermission(user.role, 'reports:approve')) {
      return res.status(403).json({ error: 'Supervisor or agency administrator approval is required for final export approval.' });
    }
    report.status = 'approved_for_export';
    report.approvedByName = user.fullName;
    report.approvedAt = new Date().toISOString();
  } else if (req.body?.status === 'in_review' || req.body?.status === 'draft') {
    report.status = req.body.status;
  }
  report.version += 1;
  report.updatedAt = new Date().toISOString();
  report.versions.unshift({
    version: report.version,
    generatedAt: report.updatedAt,
    generatedByName: user.fullName,
    changeNote: req.body?.status === 'approved_for_export' ? 'Approved for controlled export.' : 'Updated investigator comments.',
    summary: report.status,
  });
  saveDb();

  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: report.status === 'approved_for_export' ? 'report.approved' : 'report.updated',
    resourceType: 'report',
    resourceId: report.reportCode,
    outcome: 'success',
    details: `Report ${report.reportCode} updated to v${report.version} (${report.status}).`,
    ipAddress: req.ip || 'unknown',
  });
  res.json({ report });
});

app.get('/api/v1/reports/:id/export', requireAuth, requirePerm('reports:read'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const report = db.reports.find((r) => r.id === req.params.id);
  if (!report || report.agencyId !== user.agencyId) return res.status(404).json({ error: 'Report not found.' });
  const c = db.cases.find((x) => x.id === report.caseId);
  const evList = db.evidenceItems.filter((e) => e.caseId === report.caseId);
  const format = String(req.query.format ?? 'json').toLowerCase();

  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'report.exported',
    resourceType: 'report',
    resourceId: report.reportCode,
    outcome: 'success',
    details: `Exported ${report.reportCode} v${report.version} in ${format} format.`,
    ipAddress: req.ip || 'unknown',
  });

  if (format === 'csv') {
    const header = 'evidence_code,file_name,category,size_bytes,verification_status,sha256_original\n';
    const rows = evList
      .map((e) => `"${e.evidenceCode}","${e.fileName.replace(/"/g, '""')}","${e.category}",${e.sizeBytes},"${e.verificationStatus}","${e.sha256Original}"`)
      .join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${report.reportCode}_evidence_register.csv"`);
    return res.send(header + rows);
  }

  if (format === 'doc' || format === 'html') {
    const docHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(report.reportCode)}</title>
    <style>body{font-family:Arial,sans-serif;color:#0b1428;max-width:800px;margin:40px auto;line-height:1.5;}h1,h2{color:#142d50;border-bottom:1px solid #cbd5e1;padding-bottom:6px;}li{margin-bottom:4px;}.meta{font-size:12px;color:#475569;}</style></head>
    <body>
    <h1>SENTRIX AI — ${escapeHtml(report.title)}</h1>
    <p class="meta">Report Code: ${escapeHtml(report.reportCode)} · Version: v${report.version} · Status: ${escapeHtml(report.status)} · Case: ${escapeHtml(c?.caseNumber ?? '')} · Synthetic Demonstration Data</p>
    <h2>1. Executive Summary</h2><p>${escapeHtml(report.executiveSummary)}</p>
    <h2>2. Investigation Scope</h2><p>${escapeHtml(report.investigationScope)}</p>
    <h2>3. Reported Claims</h2><ul>${report.reportedClaims.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
    <h2>4. Preserved Evidence Register</h2><ul>${report.observedEvidenceSummary.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
    <h2>5. Deterministic Analytical Results</h2><ul>${report.deterministicResultsSummary.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
    <h2>6. AI-Generated Hypotheses (Review Required)</h2><ul>${report.aiHypothesesSummary.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
    <h2>7. Investigator-Confirmed Findings</h2><ul>${report.investigatorConfirmedFindings.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
    <h2>8. Financial Analysis</h2><p>${escapeHtml(report.financialSummary)}</p>
    <h2>9. Threat Intelligence</h2><p>${escapeHtml(report.threatIntelSummary)}</p>
    <h2>10. Contradictions & Gaps</h2><ul>${[...report.contradictionsSummary, ...report.missingEvidenceGaps].map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
    <h2>11. Limitations & Disclaimer</h2><ul>${report.limitations.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
    <h2>12. Investigator Comments</h2><p>${escapeHtml(report.investigatorComments || 'None recorded.')}</p>
    <p class="meta">Approval: ${escapeHtml(report.approvedByName ? `${report.approvedByName} at ${report.approvedAt}` : 'Pending Supervisor Approval')} · Tagline: Intelligence Behind Every Investigation.</p>
    </body></html>`;
    res.setHeader('Content-Type', format === 'doc' ? 'application/msword' : 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${report.reportCode}.${format === 'doc' ? 'doc' : 'html'}"`);
    return res.send(docHtml);
  }

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${report.reportCode}.json"`);
  return res.send(JSON.stringify({ report, caseNumber: c?.caseNumber, evidence: evList }, null, 2));
});

// Tasks
app.get('/api/v1/tasks', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const caseIds = new Set(getAuthorizedCases(user).map((c) => c.id));
  const tasks = db.tasks
    .filter((t) => caseIds.has(t.caseId))
    .map((t) => ({ ...t, caseNumber: db.cases.find((c) => c.id === t.caseId)?.caseNumber ?? t.caseId }));
  res.json({ tasks });
});

app.post('/api/v1/tasks', requireAuth, requirePerm('tasks:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const schema = z.object({
    caseId: z.string(),
    title: z.string().min(3).max(160),
    description: z.string().max(1000).default(''),
    assigneeName: z.string().default(user.fullName),
    priority: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
    dueDate: z.string().default('2026-12-30'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid task payload.' });
  const c = db.cases.find((x) => x.id === parsed.data.caseId);
  if (!c || !canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) return res.status(403).json({ error: 'Access denied.' });
  const task = {
    id: `tsk-${crypto.randomUUID().slice(0, 8)}`,
    caseId: c.id,
    agencyId: c.agencyId,
    title: parsed.data.title,
    description: parsed.data.description,
    assigneeName: parsed.data.assigneeName,
    priority: parsed.data.priority,
    status: 'open' as const,
    dueDate: parsed.data.dueDate,
    createdAt: new Date().toISOString(),
  };
  db.tasks.unshift(task);
  saveDb();
  res.status(201).json({ task });
});

app.patch('/api/v1/tasks/:id', requireAuth, requirePerm('tasks:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const task = db.tasks.find((t) => t.id === req.params.id);
  if (!task || task.agencyId !== user.agencyId) return res.status(404).json({ error: 'Task not found.' });
  if (['open', 'in_progress', 'awaiting_approval', 'completed'].includes(req.body?.status)) {
    task.status = req.body.status;
  }
  saveDb();
  res.json({ task });
});

// Legal Request Tracker (Manual record keeping ONLY — never transmits externally)
app.get('/api/v1/legal-requests', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const caseIds = new Set(getAuthorizedCases(user).map((c) => c.id));
  const items = db.legalRequests
    .filter((l) => caseIds.has(l.caseId))
    .map((l) => ({ ...l, caseNumber: db.cases.find((c) => c.id === l.caseId)?.caseNumber ?? l.caseId }));
  res.json({ legalRequests: items });
});

app.post('/api/v1/legal-requests', requireAuth, requirePerm('legal:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const schema = z.object({
    caseId: z.string(),
    authorizationRef: z.string().min(3).max(120),
    recipientOrganization: z.string().min(2).max(160),
    requestType: z.string().min(2).max(120),
    summary: z.string().max(1000).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid legal request fields.' });
  const c = db.cases.find((x) => x.id === parsed.data.caseId);
  if (!c || !canAccessCase(user, c.agencyId, c.sharedWithAgencyIds)) return res.status(403).json({ error: 'Access denied.' });
  const now = new Date().toISOString();
  const record = {
    id: `lr-${crypto.randomUUID().slice(0, 8)}`,
    referenceCode: `LR-2026-${String(db.legalRequests.length + 43).padStart(4, '0')}`,
    caseId: c.id,
    agencyId: c.agencyId,
    authorizationRef: parsed.data.authorizationRef,
    recipientOrganization: parsed.data.recipientOrganization,
    requestType: parsed.data.requestType,
    submissionStatus: 'draft' as const,
    responseStatus: 'not_sent' as const,
    summary: parsed.data.summary,
    createdByName: user.fullName,
    updatedAt: now,
    history: [{ timestamp: now, actor: user.fullName, note: 'Created manual legal request tracking record.' }],
  };
  db.legalRequests.unshift(record);
  saveDb();
  appendAudit({
    agencyId: user.agencyId,
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'legal_request.logged',
    resourceType: 'legal_request',
    resourceId: record.referenceCode,
    outcome: 'success',
    details: 'Logged manual request tracking entry (no external transmission).',
    ipAddress: req.ip || 'unknown',
  });
  res.status(201).json({ legalRequest: record });
});

app.patch('/api/v1/legal-requests/:id', requireAuth, requirePerm('legal:write'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const lr = db.legalRequests.find((l) => l.id === req.params.id);
  if (!lr || lr.agencyId !== user.agencyId) return res.status(404).json({ error: 'Legal request not found.' });
  if (req.body?.submissionStatus) lr.submissionStatus = req.body.submissionStatus;
  if (req.body?.responseStatus) lr.responseStatus = req.body.responseStatus;
  lr.updatedAt = new Date().toISOString();
  lr.history.push({ timestamp: lr.updatedAt, actor: user.fullName, note: `Status updated: ${lr.submissionStatus} / ${lr.responseStatus}` });
  saveDb();
  res.json({ legalRequest: lr });
});

// Notifications
app.get('/api/v1/notifications', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const items = db.notifications.filter((n) => n.agencyId === req.user!.agencyId);
  res.json({ notifications: items });
});

app.post('/api/v1/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  for (const n of db.notifications) {
    if (n.agencyId === req.user!.agencyId) n.read = true;
  }
  saveDb();
  res.json({ ok: true });
});

// Admin, Audit & Settings
app.get('/api/v1/admin/audit', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const q = String(req.query.q ?? '').toLowerCase().trim();
  const outcome = String(req.query.outcome ?? '').trim();

  let list = db.auditEvents.filter((a) => a.agencyId === user.agencyId);
  if (outcome && outcome !== 'all') list = list.filter((a) => a.outcome === outcome);
  if (q) {
    list = list.filter(
      (a) =>
        a.action.toLowerCase().includes(q) ||
        a.actorName.toLowerCase().includes(q) ||
        a.resourceId.toLowerCase().includes(q) ||
        a.details.toLowerCase().includes(q)
    );
  }
  res.json({ auditEvents: list });
});

app.get('/api/v1/admin/agencies', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const user = req.user!;
  const agencies = db.agencies.map((a) => ({
    ...a,
    isCurrent: a.id === user.agencyId,
    caseCount: a.id === user.agencyId ? db.cases.filter((c) => c.agencyId === a.id).length : null,
    userCount: a.id === user.agencyId ? db.users.filter((u) => u.agencyId === a.id).length : null,
  }));
  res.json({ agencies });
});

app.get('/api/v1/admin/users', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const users = db.users
    .filter((u) => u.agencyId === req.user!.agencyId)
    .map(toPublicUser);
  res.json({ users });
});

app.patch('/api/v1/admin/users/:id', requireAuth, requirePerm('admin:users'), (req: AuthedRequest, res) => {
  const db = getDb();
  const target = db.users.find((u) => u.id === req.params.id && u.agencyId === req.user!.agencyId);
  if (!target) return res.status(404).json({ error: 'User not found in your agency.' });
  if (req.body?.status === 'active' || req.body?.status === 'suspended') {
    target.status = req.body.status;
  }
  if (['agency_admin', 'supervisor', 'investigator', 'forensic_analyst', 'auditor'].includes(req.body?.role)) {
    target.role = req.body.role;
  }
  saveDb();
  appendAudit({
    agencyId: req.user!.agencyId,
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.role,
    action: 'admin.user_updated',
    resourceType: 'user',
    resourceId: target.id,
    outcome: 'success',
    details: `Updated user ${target.fullName} (${target.role}, ${target.status}).`,
    ipAddress: req.ip || 'unknown',
  });
  res.json({ user: toPublicUser(target) });
});

app.get('/api/v1/admin/settings', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const settings =
    db.settings.find((s) => s.agencyId === req.user!.agencyId) ?? db.settings[0];
  res.json({
    settings,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

app.patch('/api/v1/admin/settings', requireAuth, requirePerm('settings:write'), (req: AuthedRequest, res) => {
  const db = getDb();
  const settings = db.settings.find((s) => s.agencyId === req.user!.agencyId);
  if (!settings) return res.status(404).json({ error: 'Agency settings not found.' });
  if (typeof req.body?.defangUrlsByDefault === 'boolean') settings.defangUrlsByDefault = req.body.defangUrlsByDefault;
  if (typeof req.body?.requireDualApprovalForExport === 'boolean') settings.requireDualApprovalForExport = req.body.requireDualApprovalForExport;
  if (typeof req.body?.syntheticBannerVisible === 'boolean') settings.syntheticBannerVisible = req.body.syntheticBannerVisible;
  if (typeof req.body?.retentionPolicyDays === 'number' && req.body.retentionPolicyDays >= 30 && req.body.retentionPolicyDays <= 3650) {
    settings.retentionPolicyDays = req.body.retentionPolicyDays;
  }
  saveDb();
  res.json({ settings });
});

// Mount Vite in dev or serve static dist in production
async function startServer() {
  getDb(); // Initialize & seed synthetic database + original files
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`SENTRIX AI server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SENTRIX AI server:', err);
  process.exit(1);
});
