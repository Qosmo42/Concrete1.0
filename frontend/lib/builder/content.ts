// Server-only helpers for the Model Builder: read project files and chapters,
// syntax-highlight code, and build project trees.
import { promises as fs } from "fs";
import path from "path";
import { createHighlighter, type Highlighter } from "shiki";
import { STEPS } from "./steps";

/** The project root: the frontend runs from <root>/frontend. */
export const REPO_ROOT = path.resolve(process.cwd(), "..");
const CHAPTERS_DIR = path.join(REPO_ROOT, "chapters");

export async function readRepoFile(rel: string): Promise<string | null> {
  const full = path.resolve(REPO_ROOT, rel);
  if (!full.startsWith(REPO_ROOT + path.sep)) return null; // never read outside the project
  try {
    return await fs.readFile(full, "utf8");
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ highlighting
const LANGS = ["python", "typescript", "tsx", "javascript", "json", "jsonl", "bash", "css", "markdown", "makefile", "ini"] as const;
let highlighter: Promise<Highlighter> | null = null;
function getHighlighter() {
  highlighter ??= createHighlighter({ themes: ["github-light"], langs: [...LANGS] });
  return highlighter;
}

export function langFor(file: string): string {
  const base = path.basename(file);
  if (base === "Makefile") return "makefile";
  if (base.startsWith(".env")) return "ini";
  const ext = path.extname(file).toLowerCase();
  return (
    { ".py": "python", ".ts": "typescript", ".tsx": "tsx", ".mjs": "javascript", ".js": "javascript",
      ".json": "json", ".jsonl": "jsonl", ".css": "css", ".md": "markdown", ".sh": "bash" } as Record<string, string>
  )[ext] ?? "text";
}

export async function highlight(code: string, lang: string): Promise<string> {
  const h = await getHighlighter();
  const known = (LANGS as readonly string[]).includes(lang);
  return h.codeToHtml(code, { lang: known ? lang : "text", theme: "github-light" });
}

// ------------------------------------------------------------ chapters
export type ChapterMeta = { slug: string; title: string; number: string };

export async function listChapters(): Promise<ChapterMeta[]> {
  const files = (await fs.readdir(CHAPTERS_DIR)).filter((f) => /^\d\d-.*\.md$/.test(f)).sort();
  return Promise.all(
    files.map(async (f) => {
      const text = await fs.readFile(path.join(CHAPTERS_DIR, f), "utf8");
      const h1 = text.match(/^# (.+)$/m)?.[1] ?? f;
      return { slug: f.replace(/\.md$/, ""), title: h1.replace(/^Chapter \d+ — /, ""), number: f.slice(0, 2) };
    }),
  );
}

export async function readChapter(slug: string): Promise<string | null> {
  if (!/^[\w-]+$/.test(slug)) return null;
  try {
    return await fs.readFile(path.join(CHAPTERS_DIR, `${slug}.md`), "utf8");
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ trees
export type TreeEntry = { path: string; step: number; isDir?: boolean };
export type TreeNode = { name: string; path: string; isDir: boolean; step: number; children: TreeNode[] };

/** Files + folders introduced up to (and including) `uptoStep` (1-based). */
export function entriesUpTo(uptoStep: number): TreeEntry[] {
  const out: TreeEntry[] = [];
  STEPS.slice(0, uptoStep).forEach((s, i) => {
    (s.folders ?? []).forEach((d) => out.push({ path: d, step: i + 1, isDir: true }));
    s.files.forEach((f) => out.push({ path: f.path, step: i + 1 }));
  });
  return out;
}

export function buildTree(entries: TreeEntry[]): TreeNode {
  const root: TreeNode = { name: ".", path: "", isDir: true, step: 0, children: [] };
  for (const e of entries) {
    const parts = e.path.split("/");
    let node = root;
    parts.forEach((part, i) => {
      const isLast = i === parts.length - 1;
      const p = parts.slice(0, i + 1).join("/");
      let child = node.children.find((c) => c.name === part);
      if (!child) {
        child = { name: part, path: p, isDir: !isLast || !!e.isDir, step: e.step, children: [] };
        node.children.push(child);
      } else {
        child.step = Math.min(child.step, e.step);
      }
      node = child;
    });
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root;
}

export function fileAnchor(p: string) {
  return "file-" + p.replace(/[^a-zA-Z0-9]+/g, "-");
}
