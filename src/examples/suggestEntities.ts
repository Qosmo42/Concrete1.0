import { indexProject, type Clause, type Entity, type Project } from "../domain/model";
import { mentionsOf } from "../domain/entities";
import { suggestTerms, tagTerm, termPosition, visibleSlots } from "../domain/ruleTerms";
import { examples } from "./index";
import { exampleTerms } from "./entityNames";

export type EntitySuggestion = {
  entity: Entity;
  matches: { id: string; where: string; text: string; start: number }[];
};

function content(c: Clause) {
  return JSON.stringify([c.kind, c.name, c.time, c.values, c.parameters, c.bindings], (key, value) => {
    if (key === "mentions") return undefined;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(Object.keys(value).sort().map(name => [name, value[name]]));
    }
    return value;
  });
}

// 只对仍与示例一致的条款使用示例专名。自编条款只建议有明确参数类别的完整名称。
export function suggestEntities(project: Project) {
  const index = indexProject(project);
  const example = examples.find(e => e.project.duty === project.duty);
  const builtIn = example && indexProject(example.project);
  const entities = structuredClone(project.entities ?? []);
  const clauses = structuredClone([...index.values()].map(r => r.c));
  const known = [], authored = [];
  for (const c of clauses) {
    const ref = builtIn?.get(c.id)?.c;
    if (ref && content(c) === content(ref)) known.push(c);
    else authored.push(c);
  }
  if (known.length) suggestTerms(known, entities, exampleTerms[project.duty]);
  suggestTerms(authored, entities);
  const choices = new Map(entities.map(entity => [entity.id, { entity, matches: [] } as EntitySuggestion]));
  for (const c of clauses) {
    const row = index.get(c.id)!;
    const before = visibleSlots(row.c);
    for (const [i, slot] of visibleSlots(c).entries()) {
      const prior = new Set(mentionsOf(before[i]).map(m => m.start));
      for (const mark of mentionsOf(slot)) {
        if (prior.has(mark.start)) continue;
        choices.get(mark.entity)!.matches.push({
          id: termPosition(c, i, mark.start), text: slot.text, start: mark.start,
          where: row.path + row.number + " " + c.name + " · " + slot.label,
        });
      }
    }
  }
  return [...choices.values()].filter(row => row.matches.length);
}

export function acceptSuggestions(project: Project, choices: EntitySuggestion[], selected: Set<string>) {
  const clauses = [...indexProject(project).values()].map(row => row.c);
  let total = 0;
  for (const { entity, matches } of choices) {
    const ids = new Set(matches.filter(m => selected.has(m.id)).map(m => m.id));
    if (!ids.size) continue;
    total += tagTerm(clauses, project.entities ??= [], [entity.kind, entity.name], ids);
  }
  if (total !== selected.size) throw Error("条款用词已经变化，请重新整理实体。");
  return total;
}
