import { newMechanic, type Clause, type Kind, type Mechanic, type Phase, type Project } from "../domain/model";
import { newClause } from "../domain/templates";

type Timing = string | [Clause["time"]["mode"], string, string?, string?];
export function rule(id: string, name: string, kind: Kind, timing: Timing,
  fields: Record<string, string>, gap = "", impact = "", evidence = "") {
  const c = newClause(kind, name, id);
  const [mode, ref, at = "", seconds = ""] = typeof timing === "string" ? ["指定时点" as const, "", timing] : timing;
  const time = { mode, at: mode === "指定时点" ? at : "", ref, seconds, qualifier: mode === "指定时点" ? "" : at };
  return { ...c, values: { ...c.values, ...fields }, time, gap, impact, evidence };
}

export const effect = (id: string, name: string, at: Timing, action: string, gap = "", impact = "") =>
  rule(id, name, "effect", at, { action }, gap, impact);

export function example(id: string, title: string, lesson: string, question: string, answer: string,
  clauses: Clause[], scope = "", source = ""): Mechanic {
  return { ...newMechanic(title, id), scope, lesson, question, answer, clauses, source };
}

export const phase = (id: string, title: string, mechanics: Mechanic[]): Phase => ({ id, title, mechanics });

export function raid(n: number, short: string, phases: Phase[], source: string): Project {
  return {
    format: "mmw.mechanics", version: "0.2", type: "raid", duty: `m${8 + n}s`,
    name: "阿卡狄亚零式登天斗技场 重量级" + n, short, phases, source,
  };
}

export const wiki = (n: number) => `FF14 中文维基 · 零式重量级 ${n}（7.4）\nhttps://ff14.huijiwiki.com/wiki/阿卡狄亚零式登天斗技场_重量级${n}`;
