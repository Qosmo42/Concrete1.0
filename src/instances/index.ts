import { collectRules } from "../domain/rules";
import type { Instance } from "./factory";
import { selection } from "./selection";
import { control } from "./control";
import { timing } from "./timing";
import { space } from "./space";
import { records } from "./records";

export const instances = [...selection, ...control, ...space, ...records, ...timing];
export const families = [...new Set(instances.map(item => item.family))];

export function instanceRules({ project, title }: Instance) {
  const mechanic = project.phases[0].mechanics[0];
  const rules = collectRules({ project, mechanic, label: title, ids: mechanic.clauses.map(c => c.id), known: [] });
  rules.instance = true;
  return rules;
}
