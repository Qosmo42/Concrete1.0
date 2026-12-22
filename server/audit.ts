import crypto from 'crypto';
import fs from 'fs';
import type { AuditEntry } from '../src/types';
import { AUDIT_LOG_FILE } from './config';

const MAX_IN_MEMORY_AUDIT = 120;
const entries: AuditEntry[] = [];

type AuditListener = (entry: AuditEntry) => void;
const listeners = new Set<AuditListener>();

export function onAuditEntry(listener: AuditListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function truncate(text: string, maxLen = 220): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

export function recordAudit(input: Omit<AuditEntry, 'id' | 'timestamp'>): AuditEntry {
  const entry: AuditEntry = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    tool: input.tool,
    category: input.category,
    status: input.status,
    argsPreview: truncate(input.argsPreview || ''),
    resultPreview: truncate(input.resultPreview || ''),
  };

  entries.unshift(entry);
  if (entries.length > MAX_IN_MEMORY_AUDIT) {
    entries.length = MAX_IN_MEMORY_AUDIT;
  }

  try {
    const line = JSON.stringify({
      time: new Date(entry.timestamp).toISOString(),
      tool: entry.tool,
      category: entry.category,
      status: entry.status,
      args: entry.argsPreview,
      result: entry.resultPreview,
    });
    fs.appendFile(AUDIT_LOG_FILE, `${line}\n`, 'utf8', () => {
      // Non-fatal file logging error
    });
  } catch {
    // Keep server alive if log file cannot be written
  }

  for (const listener of listeners) {
    listener(entry);
  }
  return entry;
}

export function getAuditEntries(): AuditEntry[] {
  return [...entries];
}

export function loadInitialAuditFromDisk(): void {
  try {
    if (!fs.existsSync(AUDIT_LOG_FILE)) return;
    const raw = fs.readFileSync(AUDIT_LOG_FILE, 'utf8');
    const lines = raw.trim().split('\n').slice(-40);
    for (const line of lines.reverse()) {
      if (!line.trim()) continue;
      const parsed = JSON.parse(line) as {
        time?: string;
        tool?: string;
        category?: AuditEntry['category'];
        status?: AuditEntry['status'];
        args?: string;
        result?: string;
      };
      entries.push({
        id: crypto.randomUUID(),
        timestamp: parsed.time ? Date.parse(parsed.time) : Date.now(),
        tool: parsed.tool || 'unknown',
        category: parsed.category || 'system',
        status: parsed.status || 'ok',
        argsPreview: parsed.args || '',
        resultPreview: parsed.result || '',
      });
    }
  } catch {
    // Ignore malformed existing audit.log
  }
}
