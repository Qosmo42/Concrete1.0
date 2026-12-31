import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigStore, maskSecret, type SecretCipher } from "../server/config.js";
import { sanitizeErrorMessage } from "../server/sanitize.js";

function makeMockCipher(opts: { failDecrypt?: boolean } = {}): SecretCipher {
  return {
    isAvailable: () => true,
    encrypt: (plain: string) => Buffer.from(`ENC::${plain}`, "utf8").toString("base64"),
    decrypt: (cipherB64: string) => {
      if (opts.failDecrypt) throw new Error("Keychain decryption failed");
      const decoded = Buffer.from(cipherB64, "base64").toString("utf8");
      if (!decoded.startsWith("ENC::")) throw new Error("Corrupt ciphertext");
      return decoded.slice(5);
    },
  };
}

describe("Credential storage, removal, and secret redaction", () => {
  let tmpDir: string;
  let configPath: string;
  let fakeCliPath: string;
  const origEnv = { ...process.env };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "opensky-cred-"));
    configPath = path.join(tmpDir, "config.json");
    fakeCliPath = path.join(tmpDir, "orgo-cli-creds.json");
    delete process.env.ORGO_API_KEY;
    delete process.env.OPENAI_API_KEY;
  });

  afterEach(() => {
    process.env = { ...origEnv };
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("encrypts secrets via Keychain cipher, enforces mode 0600 even on looser pre-existing files, and shows last 4 chars only", () => {
    // Seed a pre-existing loose-mode file (0644)
    fs.writeFileSync(configPath, "{}", { mode: 0o644 });
    fs.chmodSync(configPath, 0o644);

    const store = new ConfigStore({
      configPath: () => configPath,
      cipher: makeMockCipher(),
      orgoCliCredsPath: () => fakeCliPath,
    });

    const syntheticOrgo = "placeholder-orgo-token-7788";
    const syntheticOpenAI = "placeholder-openai-token-9900";

    const { publicConfig } = store.updateConfig({
      orgoApiKey: syntheticOrgo,
      openaiApiKey: syntheticOpenAI,
    });

    // File permissions tightened to 0600
    const mode = fs.statSync(configPath).mode & 0o777;
    expect(mode).toBe(0o600);

    // Raw file does not contain plaintext keys
    const rawOnDisk = fs.readFileSync(configPath, "utf8");
    expect(rawOnDisk).not.toContain(syntheticOrgo);
    expect(rawOnDisk).not.toContain(syntheticOpenAI);

    // Public config exposes only last 4 characters and reports Keychain source
    expect(publicConfig.orgoKeySource).toBe("keychain");
    expect(publicConfig.orgoKeyPreview).toBe("••••7788");
    expect(publicConfig.openaiKeySource).toBe("keychain");
    expect(publicConfig.openaiKeyPreview).toBe("••••9900");
    expect(JSON.stringify(publicConfig)).not.toContain("placeholder-orgo");
    expect(JSON.stringify(publicConfig)).not.toContain("placeholder-openai");
  });

  it("preserves ciphertext and reports a recovery warning if Keychain decryption fails", () => {
    const writer = new ConfigStore({
      configPath: () => configPath,
      cipher: makeMockCipher(),
    });
    writer.updateConfig({ orgoApiKey: "placeholder-orgo-token-4321" });
    const savedBefore = fs.readFileSync(configPath, "utf8");

    const brokenReader = new ConfigStore({
      configPath: () => configPath,
      cipher: makeMockCipher({ failDecrypt: true }),
    });
    const pub = brokenReader.getPublicConfig();
    expect(pub.orgoKeyConfigured).toBe(false);
    expect(pub.storageWarning).toContain("could not be decrypted");
    // Ciphertext remains intact on disk for recovery
    expect(fs.readFileSync(configPath, "utf8")).toBe(savedBefore);
  });

  it("supports real Remove Key with persisted tombstone preventing silent env reactivation", () => {
    process.env.ORGO_API_KEY = "test-aaaa-1111";
    const store = new ConfigStore({
      configPath: () => configPath,
      cipher: makeMockCipher(),
    });

    expect(store.getPublicConfig().orgoKeyConfigured).toBe(true);
    expect(store.getPublicConfig().orgoKeySource).toBe("env");

    // User clicks Remove -> tombstoned so env var does not silently resurrect it
    const { publicConfig, credentialsChanged } = store.updateConfig({ clearOrgoApiKey: true });
    expect(credentialsChanged).toBe(true);
    expect(publicConfig.orgoKeyConfigured).toBe(false);
    expect(publicConfig.orgoKeySource).toBe("none");

    // Survives a fresh ConfigStore instance (restart)
    const restarted = new ConfigStore({
      configPath: () => configPath,
      cipher: makeMockCipher(),
    });
    expect(restarted.getPublicConfig().orgoKeyConfigured).toBe(false);
  });

  it("never reads ~/.orgo/credentials.json silently unless explicitly opted in", () => {
    fs.writeFileSync(
      fakeCliPath,
      JSON.stringify({
        current: "default",
        profiles: { default: { apiKey: "cli-placeholder-key-5566" } },
      }),
    );

    const store = new ConfigStore({
      configPath: () => configPath,
      orgoCliCredsPath: () => fakeCliPath,
    });

    // Default: opt-in is false -> never read silently
    expect(store.getPublicConfig().orgoKeyConfigured).toBe(false);

    // Explicit opt-in -> reads CLI profile
    store.updateConfig({ settings: { allowOrgoCliCredentials: true } });
    expect(store.getPublicConfig().orgoKeyConfigured).toBe(true);
    expect(store.getPublicConfig().orgoKeySource).toBe("orgo_cli");
    expect(store.getPublicConfig().orgoKeyPreview).toBe("••••5566");
  });

  it("sanitizes bearer tokens, query tokens, and exact known secrets from error text", () => {
    const sampleValue = "aaaa-bbbb-cccc-9999";
    const noisy =
      `Upstream failed: Bearer aaaa1111bbbb2222 at wss://www.orgo.ai/ws?token=aaaa2222bbbb (${sampleValue})`;
    const clean = sanitizeErrorMessage(noisy, [sampleValue]);
    expect(clean).not.toContain("aaaa1111bbbb2222");
    expect(clean).not.toContain("aaaa2222bbbb");
    expect(clean).not.toContain(sampleValue);
    expect(clean).toContain("[REDACTED]");
    expect(maskSecret("short")).toBe("••••");
    expect(maskSecret("aaaa11112222")).toBe("••••2222");
  });
});
