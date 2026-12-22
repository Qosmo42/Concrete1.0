import { describe, expect, it } from "vitest";
import type { EventView } from "../../../shared/contract.ts";
import { applyChanges, EMPTY_DRAFT, findMe, isDirty, settle, withDraft } from "./draft.ts";

const view = (me: string | null): EventView => ({
  event: {
    id: "e",
    title: "Walk",
    description: "",
    location: "",
    duration: null,
    granularity: "day",
    dates: ["2027-01-09", "2027-01-10"],
    finalSlot: null,
    createdAt: "2026-12-20T00:00:00Z",
  },
  participants: [{ id: "a", name: "Ana", isHost: true, answers: { "2027-01-09": "free" } }],
  me,
});
const slots = ["2027-01-09", "2027-01-10"];

describe("draft", () => {
  it("is clean until something differs from what is saved", () => {
    const me = findMe(view("a"));
    expect(isDirty(EMPTY_DRAFT, me, slots)).toBe(false);
    expect(isDirty({ name: " Ana ", changes: { "2027-01-09": "free" } }, me, slots)).toBe(false);
    expect(isDirty({ name: null, changes: { "2027-01-10": null } }, me, slots)).toBe(false);
    expect(isDirty({ name: null, changes: { "2027-01-09": null } }, me, slots)).toBe(true);
    expect(isDirty({ name: "Anna", changes: {} }, me, slots)).toBe(true);
  });

  it("ignores changes to dates no longer on offer", () => {
    const draft = { name: null, changes: { "2027-01-10": "busy" as const } };
    expect(isDirty(draft, findMe(view("a")), ["2027-01-09"])).toBe(false);
  });

  it("clears and sets answers without touching the saved ones", () => {
    const saved = { "2027-01-09": "free" as const };
    expect(applyChanges(saved, { "2027-01-09": null, "2027-01-10": "maybe" })).toEqual({
      "2027-01-10": "maybe",
    });
    expect(saved).toEqual({ "2027-01-09": "free" });
  });

  it("keeps what was painted while a save was in flight", () => {
    const sent = { name: "Ana", changes: { "2027-01-09": "busy" as const } };
    expect(settle(sent, sent)).toEqual(EMPTY_DRAFT);
    expect(
      settle({ name: "Anna", changes: { "2027-01-09": null, "2027-01-10": "free" } }, sent),
    ).toEqual({ name: "Anna", changes: { "2027-01-09": null, "2027-01-10": "free" } });
  });

  it("previews a visitor only once they have answered", () => {
    expect(withDraft(view(null), { name: "Bo", changes: {} })).toHaveLength(1);
    expect(withDraft(view(null), { name: "Bo", changes: { "2027-01-09": "free" } })).toHaveLength(
      2,
    );
    expect(
      withDraft(view("a"), { name: null, changes: { "2027-01-09": "busy" } })[0]?.answers,
    ).toEqual({ "2027-01-09": "busy" });
  });
});
