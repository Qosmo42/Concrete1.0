import { fileLimit, type Material, type Project } from "./model";
import { canStoreProject } from "./projectFile";

export type Excerpt = { source: string; title: string; first: number; last: number; text: string };

export function availableMaterials(project: Project, sample?: string): Material[] {
  const list = [...(project.materials ?? [])];
  if (project.manuscript) list.push({ id: "#original", title: "导入的完整原稿", text: project.manuscript });
  if (sample) list.push({ id: "#demo", title: "示例摘记 · " + project.duty.toUpperCase(), text: sample });
  return list;
}

export function assertMaterial(material: Material) {
  if (/[\r\n]/.test(material.title)) throw Error("资料名不能包含换行。");
  if (!material.title.trim()) throw Error("填写资料名，方便切换和标记出处。");
  if (material.text.includes("\0")) throw Error("请使用纯文本资料。");
  if (!material.text.trim()) throw Error("请先粘贴或打开非空文本。");
  const encoder = new TextEncoder();
  if (encoder.encode(material.text).byteLength > fileLimit / 4) throw Error("每份资料最多 1 MiB，请分段添加。");
}

export function checkMaterial(project: Project, material: Material) {
  assertMaterial(material);
  const materials = (project.materials ?? []).filter(item => item.id !== material.id);
  if (materials.some(item => item.title.trim() === material.title.trim())) throw Error("已存在同名资料，请更换名称。");
  const combined = { ...project, materials: [...materials, material] };
  if (!canStoreProject(combined, project)) {
    throw Error("添加后工程会超过 4 MiB。请缩短资料或移除不再需要的副本。");
  }
}

export function excerptAt(source: Material, display: string, start: number, end: number): Excerpt | undefined {
  if (start < 0 || end > display.length || start >= end) return;
  const text = display.slice(start, end);
  if (!text.trim()) return;
  const first = display.slice(0, start).split("\n").length;
  const last = first + text.replace(/\n$/, "").split("\n").length - 1;
  // 浏览器中的换行为 LF，按原始资料的偏移取回 CRLF 与连续空白。
  const original = source.text.replace(/^\uFEFF/, "");
  let from = start, to = end;
  if (original.includes("\r\n")) {
    for (let i = 0; i < to; i++) {
      if (original[i] !== "\r" || original[i + 1] !== "\n") continue;
      if (i < from) from++;
      to++;
      i++;
    }
  }
  return { source: source.id, title: source.title, text: original.slice(from, to), first, last };
}

export function attribution(quote: Excerpt) {
  const lines = quote.first === quote.last ? quote.first : quote.first + "–" + quote.last;
  return `${quote.title} · 第 ${lines} 行`;
}

export function searchOffsets(body: string, query: string) {
  if (!query) return [];
  if (query.length > 512) {
    const position = body.indexOf(query);
    return position === -1 ? [] : [position];
  }
  const results: number[] = [];
  const special = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(special, "giu");
  for (const match of body.matchAll(re)) results.push(match.index);
  return results;
}

export function mechanismLine(text: string, title: string) {
  const name = title.trim();
  if (!name) return;
  const found = searchOffsets(text, name);
  return found.find(pos => /(?:^|\n)(?:#{1,5}\s*(?:\d+\s*·\s*)?|【)$/.test(text.slice(Math.max(0, pos - 64), pos))) ?? found[0];
}
