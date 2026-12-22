import { trackCaseScopes } from "./caseScopes";
import { allAtoms, indexProject, isShortName, key, type Atom, type Clause, type Entity, type EntityKind, type Mention, type Project } from "./model";
import { scopeArguments } from "./scopeInputs";
import { scopeUses } from "./scopes";
import { operations } from "./operations";
import { templates, timed } from "./templates";
import { vocabularyFor, type Vocabulary } from "./vocabulary";

import { entityTypes } from "./entityTypes";
export { entityTypes } from "./entityTypes";

export function assertEntityName(name: string) {
  if (!name.trim() || name !== name.trim() || /[「」\r\n\u0000]/u.test(name) ||
      !/[^\p{White_Space}\p{Default_Ignorable_Code_Point}]/u.test(name)) {
    throw Error("实体名不能为空、包含换行、首尾空白或「」符号。");
  }
}

export function assertDirectory(list: Entity[]) {
  const ids = new Set<string>(), names = new Set<string>();
  for (const item of list) {
    assertEntityName(item.name);
    const identity = item.kind + ":" + item.name;
    if (ids.has(item.id)) throw Error("副本实体标识重复。");
    if (names.has(identity)) throw Error(`已存在同名${item.kind}「${item.name}」。`);
    ids.add(item.id);
    names.add(identity);
  }
}

export function addEntity(project: Project, kind: EntityKind, name: string): Entity {
  const entity = { kind, name: name.trim(), id: key() };
  assertDirectory([...(project.entities ?? []), entity]);
  (project.entities ??= []).push(entity);
  return entity;
}

type Holder = Clause | Atom;
export type TextSlot = {
  holder: Holder; field: string; text: string; words?: Vocabulary; label: string;
  write: (text: string) => void;
};

export function clauseSlots(c: Clause): TextSlot[] {
  const slots: TextSlot[] = [{ holder: c, field: "name", text: c.name, label: "条款标题", write: v => { c.name = v; } }];
  if (timed(c.kind)) for (const field of ["at", "qualifier"] as const) {
    slots.push({ holder: c, field, text: c.time[field], label: field === "at" ? "触发时点" : "事件限定",
      words: vocabularyFor(c, field), write: v => { c.time[field] = v; } });
  }
  for (const f of templates[c.kind].fields) {
    if (f.options || f.unit || ["text", "ref", "alias", "counts"].includes(f.key)) continue;
    slots.push({ holder: c, field: f.key, text: c.values[f.key], label: f.label,
      words: vocabularyFor(c, f.key), write: v => { c.values[f.key] = v; } });
  }
  for (const [field, expr] of Object.entries(c.parameters ?? {})) {
    const name = field === "at" ? "触发时点" : field === "qualifier" ? "事件限定" :
      templates[c.kind].fields.find(f => f.key === field)?.label;
    for (const atom of allAtoms(expr.items)) {
      for (const [arg, spec] of Object.entries(operations[atom.op].fields)) {
        const value = atom.args[arg];
        if (spec.type !== "term" || spec.binding || typeof value !== "string") continue;
        slots.push({ holder: atom, field: arg, text: value, label: name + " · " + spec.label, words: spec.words,
          write: v => { atom.args[arg] = v; } });
      }
    }
  }
  return slots;
}

export function holders(c: Clause): Holder[] {
  return [c, ...Object.values(c.parameters ?? {}).flatMap(expr => [...allAtoms(expr.items)])];
}

export function mentionsOf(slot: TextSlot) {
  return (slot.holder.mentions ?? []).filter(m => m.field === slot.field).sort((a, b) => a.start - b.start);
}

export function unmark(holder: Holder, field: string) {
  if (!holder.mentions) return;
  holder.mentions = holder.mentions.filter(m => m.field !== field);
  if (!holder.mentions.length) delete holder.mentions;
}

// 只解除与本次文字修改重叠的标记。同一栏内其他实体仍可随目录改名。
export function editMentions(holder: Holder, field: string, before: string, after: string, entities?: Entity[]) {
  if (before === after || !holder.mentions?.some(m => m.field === field)) return;
  const widths = new Map(entities?.map(e => [e.id, e.name.length]));
  const limit = Math.min(before.length, after.length);
  let left = 0, right = 0;
  while (left < limit && before[left] === after[left]) left++;
  while (right < limit - left && before.at(-1 - right) === after.at(-1 - right)) right++;
  holder.mentions = holder.mentions.filter(m => {
    if (m.field !== field) return true;
    delete m.short;
    if (widths.get(m.entity) === after.length) {
      const words = "kind" in holder ? vocabularyFor(holder, field) : operations[holder.op].fields[field];
      const kinds = entityTypes(typeof words === "string" ? words : words?.type === "term" ? words.words : undefined);
      if (kinds.length && !entities?.some(e => e.id === m.entity && kinds.includes(e.kind))) return false;
    }
    if (m.start + widths.get(m.entity)! <= left) return true;
    if (m.start < before.length - right) return false;
    m.start += after.length - before.length;
    return true;
  });
  if (!holder.mentions.length) delete holder.mentions;
}

export function setSingleEntity(holder: Holder, field: string, entity?: string) {
  unmark(holder, field);
  if (entity) (holder.mentions ??= []).push({ field, entity, start: 0 });
}

// 引用的「名单」由来源条款维护，不能将其中一部分再标为实体。
export function boundRanges(slot: Pick<TextSlot, "holder" | "field" | "text">) {
  const { holder, field } = slot;
  if (!("bindings" in holder)) return [];
  const names = new Set(holder.bindings.filter(b => b.field === field).map(b => b.token));
  return [...slot.text.matchAll(/「([^「」]+)」/gu)].filter(m => names.has(m[1]))
    .map(m => ({ start: m.index, end: m.index + m[0].length }));
}

export function assertMentions(c: Clause, directory: Map<string, Entity>) {
  const all = holders(c).flatMap(h => h.mentions ?? []);
  if (!all.length) return;
  const seen = new Set<Mention>();
  for (const slot of clauseSlots(c)) {
    const blocked = boundRanges(slot);
    let previous = 0;
    for (const mark of mentionsOf(slot)) {
      const entity = directory.get(mark.entity);
      if (!entity || !slot.text.startsWith(entity.name, mark.start)) {
        throw Error(`「${c.name} / ${slot.label}」绑定的实体不存在或名称不匹配。`);
      }
      const allowed = entityTypes(slot.words);
      if (mark.short && ("kind" in slot.holder || slot.text !== entity.name || !isShortName(entity.name, mark.short))) {
        throw Error("「" + slot.label + "」中的简称必须来自所绑定实体的全名。");
      }
      if (slot.text === entity.name && allowed.length && !allowed.includes(entity.kind)) {
        throw Error(`「${c.name} / ${slot.label}」需要${allowed.join("或")}。`);
      }
      const end = mark.start + entity.name.length;
      if (mark.start < previous || blocked.some(s => s.start < end && s.end > mark.start)) {
        throw Error(`「${c.name} / ${slot.label}」实体与其他绑定重叠。`);
      }
      previous = end;
      seen.add(mark);
    }
  }
  if (seen.size !== all.length) throw Error(`「${c.name}」包含不能绑定实体的字段。`);
}

export function rewriteEntities(c: Clause, before: Map<string, Entity>, replacement: Map<string, Entity>) {
  if (!holders(c).some(x => x.mentions?.length)) return;
  assertMentions(c, before);
  for (const slot of clauseSlots(c)) {
    const marks = mentionsOf(slot);
    if (!marks.length) continue;
    let out = "", from = 0;
    for (const mark of marks) {
      const old = before.get(mark.entity)!;
      const next = replacement.get(mark.entity) ?? old;
      if (old.name !== next.name) delete mark.short;
      out += slot.text.slice(from, mark.start);
      from = mark.start + old.name.length;
      mark.start = out.length;
      mark.entity = next.id;
      out += next.name;
    }
    slot.write(out + slot.text.slice(from));
  }
}

export function usesOf(project: Project, id: string) {
  return [...indexProject(project).values()].filter(row => holders(row.c).some(h => h.mentions?.some(m => m.entity === id)));
}

export function renameEntity(project: Project, id: string, name: string) {
  const list = project.entities ?? [];
  const entity = list.find(e => e.id === id);
  if (!entity) throw Error("找不到要改名的实体。");
  const renamed = { ...entity, name: name.trim() };
  assertDirectory(list.map(e => e.id === id ? renamed : e));
  const directory = new Map(list.map(e => [e.id, e]));
  const uses = usesOf(project, id);
  const refresh = [...new Set(uses.map(row => row.m))].map(m => trackCaseScopes(m.cases, m.clauses));
  const replacement = new Map([[id, renamed]]);
  const next = new Map(directory).set(id, renamed);
  // 同一栏已有「结果名」时，更名可能使另一段带引号的文字变成同名引用。
  const changed = uses.map(({ c }) => {
    const copy = structuredClone(c);
    rewriteEntities(copy, directory, replacement);
    assertMentions(copy, next);
    return { c, copy };
  });
  for (const { c, copy } of changed) Object.assign(c, copy);
  if (entity.name !== renamed.name) for (const owner of scopeUses(project, id)) {
    for (const value of scopeArguments(owner.scopeRules)) {
      if (typeof value !== "string" && value.entity === id) delete value.short;
    }
  }
  entity.name = renamed.name;
  for (const update of refresh) update();
}

export function detachEntity(c: Clause, id: string) {
  for (const holder of holders(c)) {
    if (!holder.mentions) continue;
    holder.mentions = holder.mentions.filter(m => m.entity !== id);
    if (!holder.mentions.length) delete holder.mentions;
  }
}

export function removeEntity(project: Project, id: string) {
  if (scopeUses(project, id).length) throw Error("还有总句绑定了这个实体，请先在适用范围内改选。");
  if (usesOf(project, id).length) throw Error("还有条款绑定了这个实体，请先改选或解除绑定。");
  project.entities = project.entities?.filter(e => e.id !== id);
  if (!project.entities?.length) delete project.entities;
}
