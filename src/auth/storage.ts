import type { AccountRecord, AccountStore, StorageLike } from "./types.ts";

const ACCOUNTS_KEY = "eunioa:accounts:v1";
const SESSION_KEY = "eunioa:session:v1";

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function sanitizeAccountRecord(record: AccountRecord): AccountRecord {
  return {
    username: record.username,
    normalizedUsername: normalizeUsername(record.username),
    passwordSalt: record.passwordSalt,
    passwordHash: record.passwordHash,
    createdAtMs: record.createdAtMs,
    milestones: {
      customClassUnlocked: Boolean(record.milestones.customClassUnlocked),
      devUnlockCustomClass: Boolean(record.milestones.devUnlockCustomClass),
      bossesDefeated: [...record.milestones.bossesDefeated],
      totalRunsCompleted: record.milestones.totalRunsCompleted,
      totalRunsAttempted: record.milestones.totalRunsAttempted
    },
    activeCampaigns: [...record.activeCampaigns],
    runHistory: [...record.runHistory]
  };
}

export class LocalStorageAccountStore implements AccountStore {
  private readonly storage: StorageLike;

  constructor(storage: StorageLike) {
    this.storage = storage;
  }

  private readMap(): Record<string, AccountRecord> {
    const raw = this.storage.getItem(ACCOUNTS_KEY);
    if (!raw) {
      return {};
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, AccountRecord>;
      }
      return {};
    } catch {
      return {};
    }
  }

  private writeMap(map: Record<string, AccountRecord>): void {
    this.storage.setItem(ACCOUNTS_KEY, JSON.stringify(map));
  }

  getAccount(username: string): AccountRecord | null {
    const key = normalizeUsername(username);
    const map = this.readMap();
    const record = map[key];
    return record ? sanitizeAccountRecord(record) : null;
  }

  saveAccount(record: AccountRecord): void {
    const clean = sanitizeAccountRecord(record);
    const map = this.readMap();
    map[clean.normalizedUsername] = clean;
    this.writeMap(map);
  }

  hasAccount(username: string): boolean {
    const key = normalizeUsername(username);
    const map = this.readMap();
    return Object.prototype.hasOwnProperty.call(map, key);
  }

  listUsernames(): string[] {
    const map = this.readMap();
    return Object.values(map).map((account) => account.username);
  }

  getActiveSessionUsername(): string | null {
    const raw = this.storage.getItem(SESSION_KEY);
    return raw ? raw : null;
  }

  setActiveSessionUsername(username: string): void {
    this.storage.setItem(SESSION_KEY, normalizeUsername(username));
  }

  clearSession(): void {
    this.storage.removeItem(SESSION_KEY);
  }
}
