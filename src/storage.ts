import { fileLimit, parseProject } from "./domain/checks";
import { focusOf, indexProject, key, type Focus, type Project } from "./domain/model";
import { formalExamples } from "./examples/formal";
import { z } from "zod";

export type Snapshot = { project: Project; focus: Focus };
export type Draft = Snapshot & { id: string; revision: string; modified: number };
const prefix = "mmw:mechanics:02:";
const currentKey = "mmw:mechanics:current";
const envelope = z.object({
  revision: z.string(), modified: z.number(),
  focus: z.object({ phase: z.string(), mechanic: z.string(), clause: z.string() }),
  project: z.unknown(),
});

export function draftFor(project: Project, start?: string): Draft {
  const focus = focusOf(project, start ? indexProject(project).get(start)?.focus : undefined);
  return { id: key(), modified: Date.now(), revision: "", project, focus };
}

function readDraft(id: string) {
  const saved = localStorage.getItem(prefix + id);
  if (!saved) throw Error("未找到本地草稿。");
  const data = envelope.parse(JSON.parse(saved));
  const project = parseProject(data.project);
  return { ...data, id, project, focus: focusOf(project, data.focus) };
}

export function resume(): { draft: Draft; warning?: string } {
  const initial = formalExamples[2];
  try {
    const id = localStorage.getItem(currentKey);
    if (id) return { draft: readDraft(id) };
  } catch {
    return { draft: draftFor(initial.project, initial.start), warning: "上次草稿无法读取，已保留原记录。当前打开示例副本。" };
  }
  return { draft: draftFor(initial.project, initial.start) };
}

export function recent() {
  const drafts: Draft[] = [];
  let unreadable = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const id = localStorage.key(i)!;
      if (!id.startsWith(prefix)) continue;
      try {
        drafts.push(readDraft(id.slice(prefix.length)));
      } catch {
        unreadable++;
      }
    }
  } catch {
    return { drafts, error: "浏览器禁止读取本地存储。请使用工程文件保存。" };
  }
  return { drafts: drafts.sort((a, b) => b.modified - a.modified),
    error: unreadable ? `有 ${unreadable} 份记录无法解析，已保留原始数据。` : "" };
}

export function saveDraft(draft: Draft) {
  const existing = localStorage.getItem(prefix + draft.id);
  const conflict = existing ? JSON.parse(existing).revision !== draft.revision : !!draft.revision;
  const next = { ...draft, id: conflict ? key() : draft.id, revision: key(), modified: Date.now() };
  localStorage.setItem(prefix + next.id, JSON.stringify(next));
  localStorage.setItem(currentKey, next.id);
  return { draft: next, conflict };
}

export function removeDraft(draft: Draft) {
  if (readDraft(draft.id).revision !== draft.revision) throw Error("草稿已变更，请重新打开工程列表。");
  localStorage.removeItem(prefix + draft.id);
  if (localStorage.getItem(currentKey) === draft.id) localStorage.removeItem(currentKey);
}

export async function readUtf8(file: File, limit = fileLimit) {
  if (file.size > limit) throw Error(`文件超过 ${limit / 1024 / 1024} MiB，请拆分后再打开。`);
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
  } catch {
    throw Error("无法读取文件，请检查文件权限和 UTF-8 编码。");
  }
}

export async function readJSON(file: File): Promise<unknown> {
  const text = await readUtf8(file);
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw Error("无法读取 JSON，请检查文件内容和编码。");
  }
  return data;
}

export async function readFile(file: File) {
  return parseProject(await readJSON(file));
}

export function download(name: string, body: string | Uint8Array) {
  const blob = typeof body === "string" ? new Blob([body], { type: "text/plain;charset=utf-8" })
    : new Blob([Uint8Array.from(body)], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
