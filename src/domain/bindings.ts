import { clausePlans, planFields } from "./concepts/plans";
import { indexProject, type Clause, type Entity, type Index, type Project } from "./model";
import { aliasText, renderExpression, setExpression } from "./parameters";
import { templates } from "./templates";
import { boundRanges, editMentions, unmark } from "./entities";

export function linkable(c: Clause, field: string) {
  const f = templates[c.kind].fields.find(f => f.key === field);
  return !!f && !f.options && !f.unit && !["text", "ref", "alias", "counts"].includes(field);
}

export function activeBindings(c: Clause) {
  if (!c.bindings.length) return c.bindings;
  return c.bindings.filter(b => {
    if (c.parameters?.[b.field]) return false;
    const field = templates[c.kind].fields.find(f => f.key === b.field);
    return !field?.visible || field.visible(c.values);
  });
}

// 结果绑定作用于本栏所有同名引号。手动补齐引号也可能使原来独立的用词成为结果名。
function clearQuotedMentions(c: Clause, field: string) {
  if (!c.mentions?.length || !c.bindings.length) return;
  const ranges = boundRanges({ holder: c, field, text: c.values[field] });
  c.mentions = c.mentions.filter(mark => mark.field !== field ||
    !ranges.some(range => mark.start > range.start && mark.start < range.end));
  if (!c.mentions.length) delete c.mentions;
}

export function bind(c: Clause, field: string, source: Clause, at?: number, entities?: Entity[]) {
  const token = source.values.alias;
  if (!linkable(c, field) || !token?.trim()) throw Error("该字段不能绑定此结果。");
  if (c.bindings.some(b => b.field === field && b.token === token)) throw Error("这里已经绑定了同名结果。");
  const quoted = `「${token}」`;
  const text = c.values[field];
  if (!text.includes(quoted)) {
    const pos = at ?? text.length;
    const edited = text.slice(0, pos) + quoted + text.slice(pos);
    if (entities) editMentions(c, field, text, edited, entities);
    else if (pos < text.length) unmark(c, field);
    c.values[field] = edited;
  }
  c.bindings.push({ source: source.id, token, field });
  clearQuotedMentions(c, field);
}

// 只有作者在字段上显式绑定的带引号名称参与同步。原文、注记和同名普通文本不参与。
export function resolved(c: Clause, index: Index) {
  if (!c.bindings.length && !c.parameters) return c.values;
  const result = { ...c.values };
  for (const field of new Set(activeBindings(c).map(b => b.field))) {
    result[field] = c.values[field].replace(/「([^「」]+)」/gu, (match, token) => {
      const source = c.bindings.find(x => x.field === field && x.token === token);
      if (!source) return match;
      return aliasText(c, source.source, index);
    });
  }
  for (const field of planFields(clausePlans[c.kind])) {
    const expression = c.parameters?.[field];
    if (expression) result[field] = renderExpression(expression, c, index);
  }
  return result;
}

// 同时替换绑定，避免把新名称再次当作来源。随前方名称长度的变化平移实体位置。
export function renameBoundTokens(c: Clause, field: string, names: Map<string, string>) {
  const links = c.bindings.filter(b => b.field === field);
  const changes = new Map(links.map(b => [b.token, names.get(b.source) ?? b.token]));
  if (new Set(changes.values()).size !== changes.size) throw Error("同一栏有两个结果改成了相同的名称。");
  const text = c.values[field];
  const offsets: { end: number; delta: number }[] = [];
  c.values[field] = text.replace(/「([^「」]+)」/gu, (whole, token: string, pos: number) => {
    const name = changes.get(token);
    if (!name || name === token) {
      if (!name && [...changes.values()].includes(token)) throw Error("结果名与本栏原有文字冲突，请换用其他名称。");
      return whole;
    }
    offsets.push({ end: pos + whole.length, delta: name.length - token.length });
    return "「" + name + "」";
  });
  for (const mark of c.mentions ?? []) {
    if (mark.field !== field) continue;
    mark.start += offsets.reduce((n, item) => item.end <= mark.start ? n + item.delta : n, 0);
  }
  for (const b of links) b.token = changes.get(b.token)!;
}

export function changeValue(p: Project, c: Clause, field: string, value: string) {
  setExpression(c, field);
  editMentions(c, field, c.values[field], value, p.entities);
  c.values[field] = value;
  c.bindings = c.bindings.filter(link => link.field !== field || value.includes(`「${link.token}」`));
  clearQuotedMentions(c, field);
  if (field !== "alias" || !value.trim() || /[「」\r\n]/.test(value)) return;
  for (const { c: reader } of indexProject(p).values()) {
    for (const link of reader.bindings) {
      if (link.source !== c.id || link.token === value) continue;
      const before = reader.values[link.field];
      if (before.includes(`「${value}」`)) continue;
      renameBoundTokens(reader, link.field, new Map([[c.id, value]]));
    }
  }
}
