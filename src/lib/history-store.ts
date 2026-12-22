import fs from "fs/promises";
import path from "path";
import { AuditHistoryItem, AuditResult } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const HISTORY_FILE = path.join(DATA_DIR, "audit-history.json");
const MAX_HISTORY_ITEMS = 25;

export async function readAuditHistory(): Promise<AuditHistoryItem[]> {
  try {
    const raw = await fs.readFile(HISTORY_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuditHistoryItem[]) : [];
  } catch {
    return [];
  }
}

export async function saveAuditToHistory(audit: AuditResult): Promise<AuditHistoryItem[]> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const existing = await readAuditHistory();

  const entry: AuditHistoryItem = {
    id: audit.id,
    auditedAt: audit.auditedAt,
    sourceType: audit.sourceType,
    target: audit.target,
    fullName: audit.fullName,
    overallScore: audit.overallScore,
    grade: audit.grade,
    primaryStack: audit.stack.primaryStack,
    secretCount: audit.secretFindings.length,
    fixCount: audit.fixes.length,
    audit,
  };

  // Deduplicate by normalized target + sourceType so re-auditing updates the latest entry
  const filtered = existing.filter(
    (item) =>
      !(
        item.sourceType === entry.sourceType &&
        item.target.toLowerCase() === entry.target.toLowerCase()
      )
  );

  const updated = [entry, ...filtered].slice(0, MAX_HISTORY_ITEMS);
  await fs.writeFile(HISTORY_FILE, JSON.stringify(updated, null, 2), "utf8");
  return updated;
}

export async function clearAuditHistory(id?: string): Promise<AuditHistoryItem[]> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  if (!id) {
    await fs.writeFile(HISTORY_FILE, "[]", "utf8");
    return [];
  }
  const existing = await readAuditHistory();
  const updated = existing.filter((item) => item.id !== id);
  await fs.writeFile(HISTORY_FILE, JSON.stringify(updated, null, 2), "utf8");
  return updated;
}
