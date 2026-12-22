import { examples } from "./index";
import { profiles } from "./profiles";

export type Reading = {
  code: string; label: string; text: string; operation: string; parameters: string; step?: number;
};

export type ReadingIndex = Map<string, Reading[]>;

// 索引随包分发的复核表，避免在实例里再抄一份原句。教学稿与通用组按对应的条款顺序定位。
export function indexReadings(document: string): ReadingIndex {
  const byId = new Map(examples.flatMap(({ project }) => project.phases.flatMap(p =>
    p.mechanics.map(m => [profiles[m.id][0], m] as const))));
  const result: ReadingIndex = new Map();
  for (const section of document.split(/^### \d{2}　/m).slice(1)) {
    const id = section.match(/([a-z_0-9]+)\.mmw\.rules\.json/)?.[1];
    const source = id && byId.get(id);
    if (!id || !source) throw Error("复核表的实例文件名无对应教学稿，见 " + section.split("\n")[0]);
    const rows: Reading[] = [];
    if (source.scope) {
      const conditions = [...section.matchAll(/^- 条件 \d+　(.+)/gm)].map(m => m[1].trim());
      if (!conditions.length) throw Error(source.title + " 的组合条件缺失。");
      rows.push({ code: "总句", label: "适用条件", text: source.scope, operation: conditions.join(" + "), parameters: "" });
    }
    for (const line of section.split("\n").filter(line => /^\| \d{3} \|/.test(line))) {
      const [, code, label, raw, operation, parameters] = line.split("|").map(value => value.trim());
      const step = source.clauses.findIndex(c => label.startsWith(c.name + " · "));
      if (step < 0 || !raw || !operation || !parameters) throw Error("复核表第 " + code + " 处不能定位到原条款。");
      rows.push({ code, label, text: raw.slice(1, -1), operation, parameters, step });
    }
    result.set(id, rows);
  }
  return result;
}

const compact = (value: string) => value.toLowerCase()
  .replace(/\s+/gu, "").replace(/,/gu, "，")
  .replace(/[“『"]([^“”『』"]{1,64})[”』"]/gu, "「$1」")
  .replace(/[，。！？、：；!?;:.]+/gu, (run, start, text) =>
    start === 0 || start + run.length === text.length ? "" : run);
const omitNumbers = (value: string) => value.replace(/\d+(?:\.\d+)?/gu, "#");
const omitNames = (value: string) => value.replace(/「[^「」]{1,64}」/gu, "「」");
const letters = (value: string) => value.match(/\p{L}/gu)?.length ?? 0;

function readingKey(value: string) {
  const word = compact(value);
  const numbers = omitNumbers(word);
  const names = omitNames(numbers);
  return { word, numbers, names: names !== numbers && letters(names) >= 6 ? names : "" };
}

// 原词相同的结果优先。忽略专名时还需有足够长的动作文字，避免仅凭两个带引号的词判为同类。
function score(fragment: string, key: ReturnType<typeof readingKey>) {
  const { word: phrase, numbers: a, names: x } = readingKey(fragment);
  const { word: query, numbers: b, names: y } = key;
  if (phrase === query) return 10000;
  if (query.length >= 3 && phrase.includes(query)) return 7000 + query.length;
  if (phrase.length >= 4 && query.includes(phrase)) return 6000 + phrase.length;
  if (a.includes("#") && b.includes("#") && Math.min(a.length, b.length) >= 6) {
    if (a === b) return 5000;
    if (a.includes(b) || b.includes(a)) return 3000 + Math.min(a.length, b.length);
  }
  if (!x || !y) return 0;
  if (x === y) return 2000;
  if (x.includes(y) || y.includes(x)) return 1000 + Math.min(x.length, y.length);
  return 0;
}

export function matchingReadings(index: ReadingIndex, query: string) {
  const key = readingKey(query);
  const results = new Map<string, { rows: Reading[]; score: number }>();
  if (!key.word) return results;
  for (const [id, entries] of index) {
    const matches = entries.map(row => ({ row, score: score(row.text, key) }))
      .filter(entry => entry.score).sort((a, b) => b.score - a.score);
    if (matches.length) results.set(id, { rows: matches.map(entry => entry.row), score: matches[0].score });
  }
  return results;
}
