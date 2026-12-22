import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AuditEvent,
  CustodyEvent,
  DatabaseSchema,
  EvidenceItem,
  PublicUser,
  RoleKey,
  SessionRecord,
  User,
} from './types';
import { buildSeedDatabase, hashPassword } from './seedData';
import { computeChainedEventHash } from './forensics';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.join(DATA_DIR, 'sentrix_db.json');
export const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
export const ORIGINALS_DIR = path.join(STORAGE_ROOT, 'originals');
export const EXPORTS_DIR = path.join(STORAGE_ROOT, 'exports');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

let dbInstance: DatabaseSchema | null = null;

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(ORIGINALS_DIR, { recursive: true });
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
}

export function getDb(): DatabaseSchema {
  if (dbInstance) return dbInstance;
  ensureDirs();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      dbInstance = JSON.parse(raw) as DatabaseSchema;
      // Ensure seeded original files exist if container disk was fresh
      const firstEv = dbInstance.evidenceItems[0];
      if (firstEv && !fs.existsSync(path.join(ORIGINALS_DIR, firstEv.storedFileName))) {
        dbInstance = buildSeedDatabase(ORIGINALS_DIR);
        saveDb();
      }
      return dbInstance;
    } catch {
      dbInstance = buildSeedDatabase(ORIGINALS_DIR);
      saveDb();
      return dbInstance;
    }
  }
  dbInstance = buildSeedDatabase(ORIGINALS_DIR);
  saveDb();
  return dbInstance;
}

export function saveDb(): void {
  if (!dbInstance) return;
  ensureDirs();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(dbInstance, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function safeResolveOriginal(storedFileName: string): string | null {
  if (!storedFileName || storedFileName.includes('..') || storedFileName.includes('/') || storedFileName.includes('\\')) {
    return null;
  }
  const resolved = path.resolve(ORIGINALS_DIR, storedFileName);
  if (!resolved.startsWith(ORIGINALS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(user: User, ipAddress: string, userAgent: string): { token: string; record: SessionRecord } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const record: SessionRecord = {
    tokenHash: hashSessionToken(token),
    userId: user.id,
    agencyId: user.agencyId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
    ipAddress,
    userAgent: userAgent.slice(0, 160),
  };
  // Clean expired sessions opportunistically
  db.sessions = db.sessions.filter((s) => Date.parse(s.expiresAt) > now);
  db.sessions.push(record);
  user.lastLoginAt = record.createdAt;
  saveDb();
  return { token, record };
}

export function findUserBySessionToken(token: string): User | null {
  if (!token) return null;
  const db = getDb();
  const tokenHash = hashSessionToken(token);
  const session = db.sessions.find((s) => s.tokenHash === tokenHash);
  if (!session) return null;
  if (Date.parse(session.expiresAt) <= Date.now()) {
    db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
    saveDb();
    return null;
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user || user.status !== 'active') return null;
  return user;
}

export function revokeSession(token: string): void {
  const db = getDb();
  const tokenHash = hashSessionToken(token);
  db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
  saveDb();
}

export function toPublicUser(user: User): PublicUser {
  const db = getDb();
  const agency = db.agencies.find((a) => a.id === user.agencyId);
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    badgeNumber: user.badgeNumber,
    role: user.role,
    agencyId: user.agencyId,
    agencyName: agency?.name ?? 'Unknown Agency',
    unit: user.unit,
    status: user.status,
    mfaEnabled: user.mfaEnabled,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function appendAudit(event: Omit<AuditEvent, 'id' | 'timestamp'>): AuditEvent {
  const db = getDb();
  const record: AuditEvent = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...event,
  };
  db.auditEvents.unshift(record);
  if (db.auditEvents.length > 500) {
    db.auditEvents = db.auditEvents.slice(0, 500);
  }
  saveDb();
  return record;
}

export function appendCustodyEvent(
  evidence: EvidenceItem,
  action: CustodyEvent['action'],
  actorName: string,
  actorRole: string,
  details: string,
  hashSnapshot: string
): CustodyEvent {
  const db = getDb();
  const existing = db.custodyEvents
    .filter((c) => c.evidenceId === evidence.id)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const prevHash = existing.length > 0 ? existing[existing.length - 1].eventHash : 'GENESIS-00000000000000000000000000000000';
  const timestamp = new Date().toISOString();
  const eventHash = computeChainedEventHash(prevHash, `${evidence.id}|${action}|${hashSnapshot}|${timestamp}`);
  const record: CustodyEvent = {
    id: `cus-${crypto.randomUUID().slice(0, 8)}`,
    evidenceId: evidence.id,
    caseId: evidence.caseId,
    agencyId: evidence.agencyId,
    action,
    actorName,
    actorRole,
    details,
    hashSnapshot,
    previousEventHash: prevHash,
    eventHash,
    timestamp,
  };
  db.custodyEvents.push(record);
  saveDb();
  return record;
}

// RBAC Permission Matrix
const ROLE_PERMISSIONS: Record<RoleKey, Set<string>> = {
  platform_admin: new Set([
    'admin:agencies',
    'admin:users',
    'audit:read',
    'settings:write',
    // Platform admin intentionally does NOT receive automatic evidence content read permission.
  ]),
  agency_admin: new Set([
    'cases:read',
    'cases:write',
    'evidence:read',
    'evidence:write',
    'agents:run',
    'findings:review',
    'reports:read',
    'reports:write',
    'reports:approve',
    'tasks:write',
    'legal:write',
    'admin:users',
    'audit:read',
    'settings:write',
  ]),
  supervisor: new Set([
    'cases:read',
    'cases:write',
    'evidence:read',
    'evidence:write',
    'agents:run',
    'findings:review',
    'reports:read',
    'reports:write',
    'reports:approve',
    'tasks:write',
    'legal:write',
    'audit:read',
  ]),
  investigator: new Set([
    'cases:read',
    'cases:write',
    'evidence:read',
    'evidence:write',
    'agents:run',
    'findings:review',
    'reports:read',
    'reports:write',
    'tasks:write',
    'legal:write',
  ]),
  forensic_analyst: new Set([
    'cases:read',
    'evidence:read',
    'evidence:write',
    'agents:run',
    'reports:read',
    'tasks:write',
  ]),
  auditor: new Set(['cases:read', 'reports:read', 'audit:read']),
};

export function hasPermission(role: RoleKey, permission: string): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function canAccessCase(user: User, caseAgencyId: string, sharedWithAgencyIds: string[] = []): boolean {
  if (user.role === 'platform_admin') return false;
  return user.agencyId === caseAgencyId || sharedWithAgencyIds.includes(user.agencyId);
}
