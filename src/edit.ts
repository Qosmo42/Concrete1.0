import path from "node:path";
import { terms } from "./task.js";

type FileInfo = { file: string; dependencies: string[]; forwards: unknown[] };
const base = (file: string) =>
  path.posix.basename(file).replace(/\.[cm]?[jt]sx?$/i, "");
// Rank nearby conventions separately from compiler-confirmed references.
export function companions(main: FileInfo, entries: FileInfo[], query: string) {
  const dir = path.posix.dirname(main.file),
    stem = base(main.file);
  const keys = new Set([...terms(dir.split("/").pop()!), ...terms(stem)]);
  const requested = new Set(terms(query));
  const result = [];
  for (const item of entries) {
    if (item === main) continue;
    const file = item.file,
      name = base(file);
    const local = path.posix.dirname(file) === dir;
    const linked =
      item.dependencies.includes(main.file) || main.dependencies.includes(file);
    const matches = terms(file).some((w) => keys.has(w));
    let reason = "";
    if (local && name === "index" && item.forwards.length) reason = "barrel";
    else if (
      /(^|[/.])(__tests__|tests?|spec)([/.]|$)/i.test(file) &&
      (linked || (name.split(".")[0] === stem && (local || matches)))
    )
      reason = "test";
    else if (
      /(^|[.-])(types?|interfaces?|models?)$/i.test(name) &&
      (local || linked)
    )
      reason = "types";
    else if (
      /^(routes?|router|registry|components|pages|navigation)([.-]|$)/i.test(
        name,
      ) &&
      (linked || local || matches || requested.has("route"))
    )
      reason = "registry";
    else if (
      linked &&
      item.forwards.length &&
      item.dependencies.includes(main.file)
    )
      reason = "re-export";
    if (reason)
      result.push({
        file,
        reason,
        score:
          Number(linked) * 2 + Number(local) + Number(requested.has(reason)),
      });
  }
  return result.sort((a, b) => b.score - a.score).slice(0, 6);
}

// Follow values returned from a hook into JSX and adjacent declarations.
export function useRanges(lines: string[], line: number) {
  const result = [[line - 2, line + 8]];
  const names = lines[line - 1]?.match(
    /\b(?:const|let)\s+(\{[^}]+\}|[\w$]+)\s*=/,
  )?.[1];
  if (!names) return result;
  const ids = new Set(names.match(/[\w$]+/g));
  for (let i = line; i < lines.length && result.length < 7; i++) {
    if (!lines[i].match(/[\w$]+/g)?.some((w) => ids.has(w))) continue;
    let end = i;
    if (/^\s*(const|let)\s/.test(lines[i])) {
      while (
        end + 1 < lines.length &&
        end < i + 14 &&
        !/;\s*$/.test(lines[end])
      )
        end++;
    }
    result.push([i, end + 2]);
    i = end;
  }
  return result;
}
