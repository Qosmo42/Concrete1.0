import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dotenv from "dotenv";
import type {
  AppSettings,
  KeySource,
  PublicConfigResponse,
  UpdateConfigRequest,
} from "../shared/types.js";

// Load optional local .env when present (never overrides explicit OS environment variables)
dotenv.config();

export interface SecretCipher {
  isAvailable: () => boolean;
  encrypt: (plaintext: string) => string;
  decrypt: (ciphertextBase64: string) => string;
}

interface StoredConfigFile {
  version?: number;
  encryptedSecrets?: {
    orgoApiKey?: string;
    openaiApiKey?: string;
  };
  // Legacy plaintext fields (migrated to encryptedSecrets automatically when Keychain is available)
  orgoApiKey?: string;
  openaiApiKey?: string;
  orgoKeyCleared?: boolean;
  openaiKeyCleared?: boolean;
  settings?: Partial<AppSettings>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  liveModel:
    process.env.OPENSKY_LIVE_MODEL === "gpt-live-1.1" ? "gpt-live-1.1" : "gpt-live-1.2",
  voice: process.env.OPENSKY_VOICE || "marin",
  speechEagerness: "medium",
  orgoAgentModel: "orgo-agent",
  useOwnOpenAIKeyForOrgo: false,
  // Privacy-first defaults: screen video to OpenAI and Orgo CLI auto-import are OFF until opted in
  visionEnabledByDefault: false,
  visionFps: 4,
  maxSteps: 250,
  autoGreet: true,
  allowOrgoCliCredentials: false,
  privacyDisclosureAccepted: false,
  defaultPreset: "medium",
};

const NOOP_CIPHER: SecretCipher = {
  isAvailable: () => false,
  encrypt: () => {
    throw new Error("OS keychain encryption is unavailable");
  },
  decrypt: () => {
    throw new Error("OS keychain decryption is unavailable");
  },
};

export interface ConfigStoreOptions {
  configPath?: () => string;
  cipher?: SecretCipher;
  orgoCliCredsPath?: () => string;
}

export function maskSecret(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length < 6) {
    return "••••";
  }
  // Expose only the final 4 characters to minimize key leakage
  return `••••${trimmed.slice(-4)}`;
}

export class ConfigStore {
  private readonly resolvePath: () => string;
  private readonly cipher: SecretCipher;
  private readonly resolveOrgoCliPath: () => string;

  constructor(options: ConfigStoreOptions = {}) {
    this.resolvePath =
      options.configPath ||
      (() => {
        if (process.env.OPENSKY_CONFIG_PATH) {
          return process.env.OPENSKY_CONFIG_PATH;
        }
        return path.join(os.homedir(), ".open-sky", "config.json");
      });
    this.cipher = options.cipher || NOOP_CIPHER;
    this.resolveOrgoCliPath =
      options.orgoCliCredsPath ||
      (() => path.join(os.homedir(), ".orgo", "credentials.json"));
  }

  private readFile(): StoredConfigFile {
    const filePath = this.resolvePath();
    try {
      if (!fs.existsSync(filePath)) return {};
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object") return {};
      return parsed as StoredConfigFile;
    } catch {
      return {};
    }
  }

  private writeFile(data: StoredConfigFile): void {
    const filePath = this.resolvePath();
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(filePath, JSON.stringify({ ...data, version: 2 }, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    // Explicitly enforce 0600 even when overwriting a pre-existing file with looser mode
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // ignore on platforms without POSIX chmod
    }
  }

  getSettings(): AppSettings {
    const file = this.readFile();
    return {
      ...DEFAULT_SETTINGS,
      ...(file.settings || {}),
    };
  }

  private resolveSecret(
    kind: "orgoApiKey" | "openaiApiKey",
  ): { value: string | undefined; source: KeySource; warning: string | null } {
    const file = this.readFile();
    const encrypted = file.encryptedSecrets?.[kind];
    if (encrypted) {
      if (this.cipher.isAvailable()) {
        try {
          const decrypted = this.cipher.decrypt(encrypted).trim();
          if (decrypted) {
            return { value: decrypted, source: "keychain", warning: null };
          }
        } catch {
          return {
            value: undefined,
            source: "none",
            warning:
              "Saved Keychain credentials could not be decrypted (common after rebuilding an unsigned macOS binary). Re-enter your API keys in Settings or click Remove to reset them.",
          };
        }
      } else {
        return {
          value: undefined,
          source: "none",
          warning:
            "Encrypted credentials exist on disk, but macOS Keychain encryption is currently unavailable.",
        };
      }
    }

    const legacyPlain = file[kind]?.trim();
    if (legacyPlain) {
      return { value: legacyPlain, source: "plaintext", warning: null };
    }

    const clearedFlag = kind === "orgoApiKey" ? file.orgoKeyCleared : file.openaiKeyCleared;
    if (clearedFlag) {
      // User explicitly removed this key; never silently resurrect it via env vars or CLI files
      return { value: undefined, source: "none", warning: null };
    }

    const envName = kind === "orgoApiKey" ? "ORGO_API_KEY" : "OPENAI_API_KEY";
    const envVal = process.env[envName]?.trim();
    if (envVal) {
      return { value: envVal, source: "env", warning: null };
    }

    // Explicit opt-in ONLY for Orgo CLI credentials (`~/.orgo/credentials.json`)
    if (kind === "orgoApiKey" && this.getSettings().allowOrgoCliCredentials) {
      try {
        const raw = JSON.parse(fs.readFileSync(this.resolveOrgoCliPath(), "utf8")) as {
          current?: string;
          profiles?: Record<string, { apiKey?: unknown }>;
        };
        const cliKey = raw.current ? raw.profiles?.[raw.current]?.apiKey : undefined;
        if (typeof cliKey === "string" && cliKey.trim()) {
          return { value: cliKey.trim(), source: "orgo_cli", warning: null };
        }
      } catch {
        // ignore missing/malformed CLI credentials
      }
    }

    return { value: undefined, source: "none", warning: null };
  }

  getOrgoApiKey(): string | undefined {
    return this.resolveSecret("orgoApiKey").value;
  }

  getOpenAIApiKey(): string | undefined {
    return this.resolveSecret("openaiApiKey").value;
  }

  getPublicConfig(): PublicConfigResponse {
    const orgo = this.resolveSecret("orgoApiKey");
    const openai = this.resolveSecret("openaiApiKey");
    const warning = orgo.warning || openai.warning || null;

    return {
      orgoKeyConfigured: Boolean(orgo.value),
      orgoKeyPreview: maskSecret(orgo.value),
      orgoKeySource: orgo.source,
      openaiKeyConfigured: Boolean(openai.value),
      openaiKeyPreview: maskSecret(openai.value),
      openaiKeySource: openai.source,
      keychainAvailable: this.cipher.isAvailable(),
      storageWarning: warning,
      settings: this.getSettings(),
    };
  }

  updateConfig(update: UpdateConfigRequest): {
    publicConfig: PublicConfigResponse;
    credentialsChanged: boolean;
  } {
    const current = this.readFile();
    const next: StoredConfigFile = {
      ...current,
      encryptedSecrets: { ...(current.encryptedSecrets || {}) },
      settings: { ...(current.settings || {}) },
    };

    let credentialsChanged = false;

    const storeKey = (kind: "orgoApiKey" | "openaiApiKey", plaintext: string) => {
      credentialsChanged = true;
      if (kind === "orgoApiKey") delete next.orgoKeyCleared;
      if (kind === "openaiApiKey") delete next.openaiKeyCleared;

      if (this.cipher.isAvailable()) {
        next.encryptedSecrets![kind] = this.cipher.encrypt(plaintext);
        delete next[kind];
      } else {
        next[kind] = plaintext;
        delete next.encryptedSecrets![kind];
      }
    };

    const removeKey = (kind: "orgoApiKey" | "openaiApiKey") => {
      credentialsChanged = true;
      delete next[kind];
      if (next.encryptedSecrets) {
        delete next.encryptedSecrets[kind];
      }
      if (kind === "orgoApiKey") next.orgoKeyCleared = true;
      if (kind === "openaiApiKey") next.openaiKeyCleared = true;
    };

    // Migrate any surviving legacy plaintext secrets into encryptedSecrets when Keychain is available
    if (this.cipher.isAvailable()) {
      for (const kind of ["orgoApiKey", "openaiApiKey"] as const) {
        if (next[kind] && !next.encryptedSecrets?.[kind]) {
          try {
            next.encryptedSecrets![kind] = this.cipher.encrypt(next[kind]!);
            delete next[kind];
          } catch {
            // keep legacy plaintext if migration fails so recoverability is preserved
          }
        }
      }
    }

    if (update.clearOrgoApiKey) {
      removeKey("orgoApiKey");
    } else if (typeof update.orgoApiKey === "string" && update.orgoApiKey.trim()) {
      storeKey("orgoApiKey", update.orgoApiKey.trim());
    }

    if (update.clearOpenaiApiKey) {
      removeKey("openaiApiKey");
    } else if (typeof update.openaiApiKey === "string" && update.openaiApiKey.trim()) {
      storeKey("openaiApiKey", update.openaiApiKey.trim());
    }

    if (update.settings && typeof update.settings === "object") {
      // Enabling Orgo CLI opt-in clears the Orgo tombstone so CLI import can take effect
      if (update.settings.allowOrgoCliCredentials === true && next.orgoKeyCleared) {
        delete next.orgoKeyCleared;
        credentialsChanged = true;
      }
      if (
        typeof update.settings.allowOrgoCliCredentials === "boolean" &&
        update.settings.allowOrgoCliCredentials !== current.settings?.allowOrgoCliCredentials
      ) {
        credentialsChanged = true;
      }
      next.settings = {
        ...next.settings,
        ...update.settings,
      };
    }

    if (next.encryptedSecrets && Object.keys(next.encryptedSecrets).length === 0) {
      delete next.encryptedSecrets;
    }

    this.writeFile(next);
    return {
      publicConfig: this.getPublicConfig(),
      credentialsChanged,
    };
  }
}
