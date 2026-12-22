import { key, newMechanic, numeral, type Mechanic, type Phase } from "./model";
import { newClause } from "./templates";

type Line = { index: number; text: string };
const at = (line: Line, message: string) => new Error(`第 ${line.index} 行 · ${message}`);
const heading = /^###\s+(\d+)\s*·\s*(.+)$/u;
const marker = /^([①-⑳㉑-㉟㊱-㊿]|（\d+）)/u;

function block(lines: Line[]) {
  let first = 0, last = lines.length;
  while (first < last && !lines[first].text.trim()) first++;
  while (last > first && !lines[last - 1].text.trim()) last--;
  return lines.slice(first, last).map(l => l.text).join("\n");
}

function parseMechanic(lines: Line[], phase: Phase) {
  const [, label, title] = heading.exec(lines[0].text)!;
  if (!title.trim()) throw at(lines[0], "缺少机制名称。");
  const m: Mechanic = newMechanic(title);
  m.originalLabel = label;
  m.source = `原稿第 ${lines[0].index} 行 · ${lines[0].text.slice(4)}`;
  let start = 1;
  while (start < lines.length && !marker.test(lines[start].text)) start++;
  m.scope = block(lines.slice(1, start));
  while (start < lines.length) {
    const line = lines[start];
    const number = numeral(m.clauses.length + 1);
    const match = /^(?:[①-⑳㉑-㉟㊱-㊿]|（\d+）)\s+\*\*(.+?)\*\*[ 　\t](.*)$/u.exec(line.text);
    if (!match || !line.text.startsWith(number) || !match[1].trim()) {
      throw at(line, `应为「${number} **条款标题**　正文」，圈号从①连续递增。`);
    }
    let end = start + 1;
    while (end < lines.length && !marker.test(lines[end].text)) end++;
    const c = newClause("text", match[1]);
    c.values.text = block([{ ...line, text: match[2] }, ...lines.slice(start + 1, end)]);
    if (!c.values.text.trim()) throw at(line, "这条效果缺少正文。");
    c.evidence = `原稿第 ${line.index} 行 · ${label}${number}`;
    m.clauses.push(c);
    start = end;
  }
  if (!m.clauses.length) throw at(lines[0], "此机制下没有识别到带圈号的条款。");
  phase.mechanics.push(m);
}

// 只接受本项目的效果试写版式。保留整稿另存，避免把导言、练习或手写指代误作结构化结果。
export function parseManuscript(text: string) {
  const chapters: Line[][] = [[]];
  const phases: Phase[] = [];
  const ignored: string[] = [];
  for (const [i, value] of text.replace(/^\uFEFF/, "").split(/\r\n?|\n/).entries()) {
    const line = { index: i + 1, text: value };
    if (/^\s*(?:~~~|```)/.test(value)) throw at(line, "整稿导入不拆代码块。宏请单独使用「粘贴原文」。");
    if (/^##\s/.test(value)) chapters.push([]);
    chapters.at(-1)!.push(line);
  }
  for (const lines of chapters) {
    if (!lines.length) continue;
    const starts: number[] = [];
    for (const [i, line] of lines.entries()) {
      if (heading.test(line.text)) starts.push(i);
      else if (/^###\s/.test(line.text)) throw at(line, "机制标题应为「### 01 · 机制名」。");
      else if (marker.test(line.text) && !starts.length) throw at(line, "条款前缺少机制标题。");
    }
    if (!starts.length) {
      if (block(lines)) ignored.push(lines[0].text.startsWith("## ") ? lines[0].text.slice(3) : "文首说明");
      continue;
    }
    const header = /^##\s+(?:(P\d+)\s*·\s*)?(.+)$/u.exec(lines[0].text);
    if (!header || !header[2].trim()) throw at(lines[0], "请在机制前添加「## 阶段名」。");
    const p: Phase = { id: key(), title: header[2], scope: block(lines.slice(1, starts[0])), mechanics: [] };
    if (header[1]) p.originalLabel = header[1];
    starts.forEach((start, i) => parseMechanic(lines.slice(start, starts[i + 1]), p));
    phases.push(p);
  }
  if (!phases.length) throw Error("未识别到机制。请按下方示例保留阶段、编号标题与圈号。");
  const mechanics = phases.flatMap(p => p.mechanics);
  return { phases, ignored, mechanisms: mechanics.length, clauses: mechanics.reduce((n, m) => n + m.clauses.length, 0) };
}
