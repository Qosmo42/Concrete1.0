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
  buildModalInputs,
  buildSelectOptions,
  buildSubject,
  collectAnswers,
  decodeCustomId,
  encodeCustomId,
  formAnswerFields,
  parseFormFields,
} from "./categories";
import { PendingStore } from "./pending";

describe("form fields", () => {
  it("parses defensively and caps at 5", () => {
    const raw = Array.from({ length: 8 }, (_, i) => ({
      key: `k${i}`,
      label: `L${i}`,
      required: i === 0,
    }));
    const f = parseFormFields([...raw, null, 3]);
    expect(f).toHaveLength(5);
    expect(f[0]).toEqual({ key: "k0", label: "L0", required: true });
    expect(parseFormFields("x")).toEqual([]);
    expect(parseFormFields([{ label: "Only label" }])[0]).toEqual({
      key: "Only label",
      label: "Only label",
      required: false,
    });
  });
  it("builds modal inputs with limits and required flag", () => {
    const [i] = buildModalInputs([{ key: "a", label: "x".repeat(100), required: true }]);
    expect(i?.label).toHaveLength(45);
    expect(i?.required).toBe(true);
    expect(i?.customId).toBe("f0");
  });
  it("collects answers, dropping blanks", () => {
    const fields = [
      { key: "a", label: "A", required: true },
      { key: "b", label: "B", required: false },
    ];
    const a = collectAnswers(fields, (id) => ({ f0: " hi ", f1: "  " })[id]);
    expect(a).toEqual({ a: "hi" });
    expect(formAnswerFields(fields, a)).toEqual([{ name: "A", value: "hi" }]);
  });
});

describe("select options", () => {
  it("limits to 25 and truncates", () => {
    const cats = Array.from({ length: 40 }, (_, i) => ({
      id: `c${i}`,
      name: "n".repeat(200),
      description: "d".repeat(300),
    }));
    const o = buildSelectOptions(cats);
    expect(o).toHaveLength(25);
    expect(o[0]?.label).toHaveLength(100);
    expect(o[0]?.description).toHaveLength(100);
  });
  it("omits empty descriptions", () => {
    expect(buildSelectOptions([{ id: "a", name: "A", description: "  " }])[0]).toEqual({
      label: "A",
      value: "a",
    });
  });
});

describe("subject", () => {
  it("uses category and first non-empty line", () => {
    expect(buildSubject("Billing", "\n  help me\nmore")).toBe("Billing – help me");
    expect(buildSubject("Billing", "")).toBe("Billing");
    expect(buildSubject("B", "x".repeat(500))).toHaveLength(100);
  });
});

describe("custom ids", () => {
  it("round trips", () => {
    const id = encodeCustomId("form", "123", "cat1");
    expect(id).toBe("omm:form:123:cat1");
    expect(decodeCustomId(id ?? "")).toEqual({ kind: "form", userId: "123", categoryId: "cat1" });
    expect(decodeCustomId("omm:cat:9")).toEqual({ kind: "cat", userId: "9" });
  });
  it("rejects bad or oversize ids", () => {
    expect(decodeCustomId("other:cat:1")).toBeNull();
    expect(decodeCustomId("omm:zzz:1")).toBeNull();
    expect(encodeCustomId("cat", "1", "x".repeat(120))).toBeNull();
  });
});

describe("PendingStore", () => {
  const user = { userId: "u", username: "U", avatarUrl: null };
  const msg = (id: string) => ({ id, content: id, attachments: [] });
  it("caps messages, dedupes and expires", () => {
    let t = 0;
    const s = new PendingStore(1000, 2, 10, () => t);
    s.push(user, msg("1"));
    s.push(user, msg("1"));
    s.push(user, msg("2"));
    s.push(user, msg("3"));
    expect(s.get("u")?.messages.map((m) => m.id)).toEqual(["1", "2"]);
    t = 1001;
    expect(s.get("u")).toBeUndefined();
  });
  it("caps users", () => {
    const s = new PendingStore(1000, 5, 1);
    expect(s.push(user, msg("1"))).not.toBeNull();
    expect(s.push({ ...user, userId: "v" }, msg("2"))).toBeNull();
    s.delete("u");
    expect(s.size).toBe(0);
  });
});
