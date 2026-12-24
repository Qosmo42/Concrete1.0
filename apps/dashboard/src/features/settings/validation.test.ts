/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import {
  formFieldsProblem,
  passwordProblem,
  rowsToMapping,
  slugKey,
  webhookUrlProblem,
} from "./validation";

describe("slugKey", () => {
  it("makes a safe key from a label", () => {
    expect(slugKey("Your Discord username!")).toBe("your_discord_username");
    expect(slugKey("  --Hello  World--  ")).toBe("hello_world");
    expect(slugKey("a".repeat(80))).toHaveLength(30);
    expect(slugKey("???")).toBe("");
  });
});

describe("formFieldsProblem", () => {
  const f = (label: string, key = slugKey(label)) => ({ label, key, required: false });
  it("accepts valid unique questions", () => {
    expect(formFieldsProblem([f("Order ID"), f("Details")])).toBeNull();
    expect(formFieldsProblem([])).toBeNull();
  });
  it("rejects blank labels, unusable keys and duplicates", () => {
    expect(formFieldsProblem([f("")])).toMatch(/label/);
    expect(formFieldsProblem([f("???")])).toMatch(/letters or numbers/);
    expect(formFieldsProblem([f("Order ID"), f("order id")])).toMatch(/same key/);
  });
});

describe("passwordProblem", () => {
  it("enforces length and confirmation", () => {
    expect(passwordProblem("short", "short")).toMatch(/10/);
    expect(passwordProblem("long-enough-pass", "different-pass!")).toMatch(/match/);
    expect(passwordProblem("long-enough-pass", "long-enough-pass")).toBeNull();
    expect(passwordProblem("x".repeat(201), "x".repeat(201))).toMatch(/too long/);
  });
});

describe("webhookUrlProblem", () => {
  it("only accepts http(s) URLs", () => {
    expect(webhookUrlProblem("https://example.com/hook")).toBeNull();
    expect(webhookUrlProblem("http://example.com")).toBeNull();
    expect(webhookUrlProblem("ftp://example.com")).not.toBeNull();
    expect(webhookUrlProblem("not a url")).not.toBeNull();
    expect(webhookUrlProblem("javascript:alert(1)")).not.toBeNull();
  });
});

describe("rowsToMapping", () => {
  it("builds a mapping and ignores blank rows", () => {
    const r = rowsToMapping([
      { discordRoleId: "123456789012345678", roleId: "role1" },
      { discordRoleId: "", roleId: "" },
    ]);
    expect(r.error).toBeNull();
    expect(r.mapping).toEqual({ "123456789012345678": "role1" });
  });
  it("rejects non-numeric ids and missing roles", () => {
    expect(rowsToMapping([{ discordRoleId: "admins", roleId: "r" }]).error).toMatch(
      /Discord role ID/,
    );
    expect(rowsToMapping([{ discordRoleId: "123456789", roleId: "" }]).error).toMatch(/Choose/);
  });
});
