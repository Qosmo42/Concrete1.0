import type { CredentialHasher } from "../wasm/bridge.ts";
import { normalizeUsername } from "./storage.ts";
import type { AccountRecord, AccountStore, AuthActionResult } from "./types.ts";

export type SaltGenerator = () => string;

export function generateBrowserSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function mapErrorMessage(code: string): string {
  switch (code) {
    case "invalid_username":
      return "Username must be 3-24 characters, start with a letter or digit, and use only letters, digits, '_' or '-'.";
    case "password_too_short":
      return "Password must be at least 8 characters long.";
    case "password_too_long":
      return "Password cannot exceed 128 characters.";
    case "duplicate_account":
      return "That username is already claimed in this browser archive.";
    case "password_mismatch":
      return "Passwords do not match.";
    case "unrecoverable_not_acknowledged":
      return "You must acknowledge that lost credentials are permanently unrecoverable.";
    case "invalid_credentials":
      return "Invalid username or password.";
    default:
      return "Authentication failed. Check your credentials and try again.";
  }
}

export class AuthService {
  private readonly store: AccountStore;
  private readonly hasher: CredentialHasher;
  private readonly createSalt: SaltGenerator;

  constructor(
    store: AccountStore,
    hasher: CredentialHasher,
    createSalt: SaltGenerator = generateBrowserSalt
  ) {
    this.store = store;
    this.hasher = hasher;
    this.createSalt = createSalt;
  }

  register(params: {
    username: string;
    password: string;
    confirmPassword: string;
    acknowledgedUnrecoverable: boolean;
    nowMs?: number;
  }): AuthActionResult {
    if (!params.acknowledgedUnrecoverable) {
      return {
        ok: false,
        code: "unrecoverable_not_acknowledged",
        message: mapErrorMessage("unrecoverable_not_acknowledged")
      };
    }

    if (params.password !== params.confirmPassword) {
      return {
        ok: false,
        code: "password_mismatch",
        message: mapErrorMessage("password_mismatch")
      };
    }

    const validation = this.hasher.validateCredentials(params.username, params.password);
    if (!validation.ok) {
      return {
        ok: false,
        code: validation.error,
        message: mapErrorMessage(validation.error)
      };
    }

    if (this.store.hasAccount(validation.username)) {
      return {
        ok: false,
        code: "duplicate_account",
        message: mapErrorMessage("duplicate_account")
      };
    }

    const salt = this.createSalt();
    const hashed = this.hasher.hashPassword(validation.username, params.password, salt);
    if (!hashed.ok) {
      return {
        ok: false,
        code: hashed.error,
        message: mapErrorMessage(hashed.error)
      };
    }

    const account: AccountRecord = {
      username: validation.username,
      normalizedUsername: normalizeUsername(validation.username),
      passwordSalt: salt,
      passwordHash: hashed.hash,
      createdAtMs: params.nowMs ?? Date.now(),
      milestones: {
        customClassUnlocked: false,
        devUnlockCustomClass: false,
        bossesDefeated: [],
        totalRunsCompleted: 0,
        totalRunsAttempted: 0
      },
      activeCampaigns: [],
      runHistory: []
    };

    this.store.saveAccount(account);
    this.store.setActiveSessionUsername(account.username);
    return { ok: true, account };
  }

  signIn(username: string, password: string): AuthActionResult {
    const account = this.store.getAccount(username);
    if (!account) {
      return {
        ok: false,
        code: "invalid_credentials",
        message: mapErrorMessage("invalid_credentials")
      };
    }

    const valid = this.hasher.verifyPassword(
      account.username,
      password,
      account.passwordSalt,
      account.passwordHash
    );
    if (!valid) {
      return {
        ok: false,
        code: "invalid_credentials",
        message: mapErrorMessage("invalid_credentials")
      };
    }

    this.store.setActiveSessionUsername(account.username);
    return { ok: true, account };
  }

  signOut(): void {
    this.store.clearSession();
  }

  getCurrentAccount(): AccountRecord | null {
    const active = this.store.getActiveSessionUsername();
    if (!active) {
      return null;
    }
    return this.store.getAccount(active);
  }

  saveAccount(account: AccountRecord): void {
    this.store.saveAccount(account);
  }
}
