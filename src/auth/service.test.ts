import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { AuthService } from "./service.ts";
import { LocalStorageAccountStore } from "./storage.ts";
import type { StorageLike } from "./types.ts";
import type { CredentialHasher } from "../wasm/bridge.ts";

class MemoryStorage implements StorageLike {
  readonly backing = new Map<string, string>();

  getItem(key: string): string | null {
    return this.backing.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.backing.set(key, value);
  }

  removeItem(key: string): void {
    this.backing.delete(key);
  }
}

const nodeTestHasher: CredentialHasher = {
  validateCredentials(username: string, password: string) {
    const trimmed = username.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,23}$/.test(trimmed)) {
      return { ok: false, error: "invalid_username" };
    }
    if (password.length < 8) {
      return { ok: false, error: "password_too_short" };
    }
    if (password.length > 128) {
      return { ok: false, error: "password_too_long" };
    }
    return { ok: true, username: trimmed };
  },
  hashPassword(username: string, password: string, salt: string) {
    const hash = createHash("sha256")
      .update(`${username.trim().toLowerCase()}:${salt}:${password}`)
      .digest("hex");
    return { ok: true, hash };
  },
  verifyPassword(username: string, password: string, salt: string, expectedHash: string) {
    const res = this.hashPassword(username, password, salt);
    return res.ok && res.hash === expectedHash;
  }
};

describe("AuthService and LocalStorageAccountStore", () => {
  it("requires explicit unrecoverable-credentials acknowledgment on registration", () => {
    const memory = new MemoryStorage();
    const store = new LocalStorageAccountStore(memory);
    const service = new AuthService(store, nodeTestHasher, () => "fixed-salt-01");

    const result = service.register({
      username: "Kaelen",
      password: "oath-of-iron-99",
      confirmPassword: "oath-of-iron-99",
      acknowledgedUnrecoverable: false
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.code, "unrecoverable_not_acknowledged");
    }
    assert.equal(store.hasAccount("Kaelen"), false);
  });

  it("hashes credentials, never stores plaintext, and initializes per-account progression", () => {
    const memory = new MemoryStorage();
    const store = new LocalStorageAccountStore(memory);
    const service = new AuthService(store, nodeTestHasher, () => "salt-alpha-99");
    const secret = "shadow-spire-777";

    const created = service.register({
      username: "Vesper_01",
      password: secret,
      confirmPassword: secret,
      acknowledgedUnrecoverable: true,
      nowMs: 1_700_000_000
    });

    assert.equal(created.ok, true);
    const persistedRaw = memory.getItem("eunioa:accounts:v1") ?? "";
    assert.equal(persistedRaw.includes(secret), false);
    assert.equal(persistedRaw.includes("salt-alpha-99"), true);

    const active = service.getCurrentAccount();
    assert.ok(active);
    assert.equal(active.username, "Vesper_01");
    assert.equal(active.milestones.customClassUnlocked, false);
    assert.deepEqual(active.activeCampaigns, []);
    assert.deepEqual(active.runHistory, []);
  });

  it("enforces unique case-insensitive usernames and verifies passwords on sign-in", () => {
    const memory = new MemoryStorage();
    const store = new LocalStorageAccountStore(memory);
    let saltCounter = 0;
    const service = new AuthService(store, nodeTestHasher, () => `salt-${++saltCounter}`);

    const first = service.register({
      username: "Thorin",
      password: "molten-anvil-20",
      confirmPassword: "molten-anvil-20",
      acknowledgedUnrecoverable: true
    });
    assert.equal(first.ok, true);

    const dup = service.register({
      username: "thorin",
      password: "different-pass-20",
      confirmPassword: "different-pass-20",
      acknowledgedUnrecoverable: true
    });
    assert.equal(dup.ok, false);
    if (!dup.ok) {
      assert.equal(dup.code, "duplicate_account");
    }

    service.signOut();
    assert.equal(service.getCurrentAccount(), null);

    const badPass = service.signIn("Thorin", "wrong-password-20");
    assert.equal(badPass.ok, false);

    const goodLogin = service.signIn("THORIN", "molten-anvil-20");
    assert.equal(goodLogin.ok, true);
    assert.equal(service.getCurrentAccount()?.username, "Thorin");
  });

  it("isolates milestones, active campaigns, and run history across accounts", () => {
    const memory = new MemoryStorage();
    const store = new LocalStorageAccountStore(memory);
    const service = new AuthService(store, nodeTestHasher, () => "salt-iso-1");

    const accA = service.register({
      username: "Aria",
      password: "glade-walker-11",
      confirmPassword: "glade-walker-11",
      acknowledgedUnrecoverable: true
    });
    assert.equal(accA.ok, true);
    if (accA.ok) {
      accA.account.milestones.bossesDefeated.push("boss_theodore");
      service.saveAccount(accA.account);
    }

    service.signOut();
    const accB = service.register({
      username: "Grim",
      password: "bog-ritual-22",
      confirmPassword: "bog-ritual-22",
      acknowledgedUnrecoverable: true
    });
    assert.equal(accB.ok, true);

    assert.deepEqual(store.getAccount("Aria")?.milestones.bossesDefeated, ["boss_theodore"]);
    assert.deepEqual(store.getAccount("Grim")?.milestones.bossesDefeated, []);
  });
});
