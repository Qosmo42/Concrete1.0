import { assertEntityName, boundRanges, clauseSlots, entityTypes, mentionsOf, type TextSlot } from "./entities";
import { allAtoms, key, type Entity, type EntityKind, type Clause } from "./model";
import { inputsFor, operations, optionsFor } from "./operations";
import { activeExpressions, activeParameter, setExpression, setInput, wordAtom } from "./parameters";
import { templates } from "./templates";
import { vocab } from "./vocabulary";
import { isCombinedWord } from "./wordCombinations";

export type NamedTerm = [kind: EntityKind, name: string];

function describesExistingTerm(text: string, entities: Entity[]) {
  const feature = operations.selectedObject.fields.feature;
  const places = vocab.positions.filter(v => v !== "未指定").flatMap(v => [v, v.replace(/侧$/, "")]);
  const modifiers = [...places, ...entities.filter(e => e.kind === "地点").map(e => e.name),
    ...(feature.type === "choice" ? feature.options : [])];
  const objects = [...vocab.objects, ...entities.filter(e => e.kind === "对象").map(e => e.name)];
  if (modifiers.some(word => text.startsWith(word) && objects.includes(text.slice(word.length)))) return true;
  if (entities.some(e => e.kind === "状态" && text === e.name + "者")) return true;
  return /(?:队员|成员|玩家|参与者|持有者|承接者|人员)$/u.test(text) &&
    [...objects, "区", "阵", "圈", "状态"].some(word => text.includes(word));
}

function slotKind(slot: TextSlot, entities: Entity[]) {
  const words = slot.words;
  if (!words || !entityTypes(words).length || !slot.text.trim()) return;
  if (isCombinedWord(slot.text) || vocab[words].includes(slot.text) || vocab.actors.includes(slot.text)) return;
  if (!["skills", "actors", "statuses", "objects", "signals"].includes(words) || slot.text.length > 64) return;
  if (/^「[^「」]+」$/u.test(slot.text) || boundRanges(slot).length) return;
  if (/[\n\r「」，。、；]/u.test(slot.text)) return;
  // 范围、方位或状态限定的成员需要作者确认选取语义，不能自动创建同名角色或对象。
  if ((words === "actors" || words === "objects") && describesExistingTerm(slot.text, entities)) return;
  if (words === "actors" && /塔|区|球|阵列|标记|物体|分身|对象|牢笼|细胞|实例/u.test(slot.text)) return "对象";
  return entityTypes(words)[0];
}

// 只让作者看得到的字段参与新绑定，保留手写回退和隐藏形状的独立内容。
export function visibleSlots(c: Clause) {
  const active = new Set(activeExpressions(c).flatMap(([, expr]) => [...allAtoms(expr.items)]));
  return clauseSlots(c).filter(slot => {
    if ("args" in slot.holder) return active.has(slot.holder) && activeParameter(slot.holder, operations[slot.holder.op].fields[slot.field]);
    if (c.parameters?.[slot.field]) return false;
    if (slot.field === "at" && c.time.mode !== "指定时点" || slot.field === "qualifier" && c.time.mode === "指定时点") return false;
    const visible = templates[c.kind].fields.find(f => f.key === slot.field)?.visible;
    return !visible || visible(c.values);
  });
}

// 只在明确另存为通用实例时处理副本，且仅展开词表中有完全相同写法的独立词条。
export function expandCommonWords(c: Clause) {
  for (const slot of visibleSlots(c)) {
    const { holder, field, text, words } = slot;
    if (!words || !vocab[words].includes(text) || !isCombinedWord(text) || mentionsOf(slot).length || boundRanges(slot).length) continue;
    if ("args" in holder) {
      const child = wordAtom(text, inputsFor(operations[holder.op].fields[field]));
      if (child) setInput(holder, field, child);
    } else {
      const atom = wordAtom(text, optionsFor(c, field));
      if (atom) {
        slot.write("");
        setExpression(c, field, { items: [atom] });
      }
    }
  }
}

export const termPosition = (c: Pick<Clause, "id">, i: number, start: number) => c.id + ":" + i + ":" + start;
function* termMatches(clauses: Clause[], entities: Entity[], [kind, name]: NamedTerm) {
  assertEntityName(name);
  const lengths = new Map(entities.map(e => [e.id, e.name.length]));
  for (const c of clauses) {
    for (const [i, slot] of visibleSlots(c).entries()) {
      if (!slot.text.includes(name)) continue;
      const allowed = entityTypes(slot.words);
      if (slot.text === name && allowed.length && !allowed.includes(kind)) continue;
      const used = boundRanges(slot);
      for (const m of mentionsOf(slot)) used.push({ start: m.start, end: m.start + lengths.get(m.entity)! });
      used.sort((a, b) => a.start - b.start);
      let cursor = 0;
      for (let at = slot.text.indexOf(name); at !== -1; at = slot.text.indexOf(name, at + name.length)) {
        while (cursor < used.length && used[cursor].end <= at) cursor++;
        if (cursor < used.length && used[cursor].start < at + name.length) continue;
        yield { id: termPosition(c, i, at), c, slot, start: at };
      }
    }
  }
}

export function findTerms(clauses: Clause[], entities: Entity[], term: NamedTerm, limit = Infinity, preferred?: string) {
  const matches = [];
  for (const hit of termMatches(clauses, entities, term)) {
    if (hit.id === preferred) {
      matches.unshift(hit);
      preferred = undefined;
    } else if (matches.length < limit) matches.push(hit);
    if (!preferred && matches.length >= limit) break;
  }
  return matches.length > limit ? matches.slice(0, limit) : matches;
}

export function tagTerm(clauses: Clause[], entities: Entity[], [kind, name]: NamedTerm, selected?: Set<string>) {
  const existing = entities.find(e => e.name === name && e.kind === kind);
  const entity = existing ?? { id: key(), kind, name };
  let count = 0;
  for (const { slot, id, start } of termMatches(clauses, entities, [kind, name])) {
    if (selected && !selected.has(id)) continue;
    (slot.holder.mentions ??= []).push({ field: slot.field, entity: entity.id, start });
    count++;
    if (selected && count === selected.size) break;
  }
  if (count && !existing) entities.push(entity);
  return count;
}

export function suggestTerms(clauses: Clause[], entities: Entity[], known?: NamedTerm[]) {
  for (const term of [...(known ?? [])].sort((a, b) => b[1].length - a[1].length)) {
    tagTerm(clauses, entities, term);
  }
  if (known) return;
  // 文件中的任意文字不参与模糊替换。只有原有绑定和完整的参数用词才提出建议。
  const proposed = new Map<string, Entity>();
  for (const c of clauses) {
    for (const slot of visibleSlots(c)) {
      if (mentionsOf(slot).length) continue;
      const kind = slotKind(slot, entities);
      if (!kind || slot.text.trim() !== slot.text) continue;
      const identity = kind + ":" + slot.text;
      let entity = proposed.get(identity);
      if (!entity) {
        entity = entities.find(e => e.kind === kind && e.name === slot.text);
        if (!entity) {
          entity = { id: key(), kind, name: slot.text };
          entities.push(entity);
        }
        proposed.set(identity, entity);
      }
      (slot.holder.mentions ??= []).push({ field: slot.field, entity: entity.id, start: 0 });
    }
  }
}

export type ReviewText = {
  id: string; title: string; label: string; text: string; slot?: number; kind?: EntityKind;
  protectedRanges: { start: number; end: number }[];
};
export type SelectedTerm = { term: NamedTerm; position: string };

export function selectedTerm(item: ReviewText, from: number, to: number): SelectedTerm {
  if (item.slot === undefined) throw Error("原文条款和宏只能整条复用。");
  if (from < 0 || to > item.text.length || from >= to) throw Error("请在一个栏位内选择用词。");
  const raw = item.text.slice(from, to);
  const name = raw.trim();
  assertEntityName(name);
  const start = from + raw.length - raw.trimStart().length;
  if (item.protectedRanges.some(r => r.start < start + name.length && r.end > start)) {
    throw Error("选词包含已绑定的实体或命名结果。请只选择未标色的文字。");
  }
  const position = termPosition({ id: item.id }, item.slot, start);
  return { term: [item.kind ?? "角色", name], position };
}

export function fixedText(clauses: Clause[], entities: Entity[]) {
  const sizes = new Map(entities.map(e => [e.id, e.name.length]));
  const list: ReviewText[] = [];
  for (const c of clauses) {
    const title = c.name || templates[c.kind].title;
    if (c.kind === "text") list.push({ id: c.id, title, label: c.values.display, text: c.values.text, protectedRanges: [] });
    for (const [i, slot] of visibleSlots(c).entries()) {
      if (!slot.text || slot.holder === c && slot.field === "name") continue;
      if (slot.words && vocab[slot.words].includes(slot.text)) continue;
      const protectedRanges = boundRanges(slot);
      for (const m of mentionsOf(slot)) protectedRanges.push({ start: m.start, end: m.start + sizes.get(m.entity)! });
      if (protectedRanges.some(t => !t.start && t.end === slot.text.length)) continue;
      protectedRanges.sort((a, b) => a.start - b.start);
      list.push({ id: c.id, title, label: slot.label, text: slot.text, slot: i, kind: entityTypes(slot.words)[0], protectedRanges });
    }
  }
  return list;
}
