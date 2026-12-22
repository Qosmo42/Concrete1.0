import { fileLimit, type Project } from "./model";

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text).byteLength;

export function fitsFile(text: string) {
  // 任一 UTF-16 代码单元至多占用三个 UTF-8 字节。小型工程不用逐字节检查。
  return text.length * 3 <= fileLimit || (text.length <= fileLimit && bytes(text) <= fileLimit);
}

export function canStoreProject(project: Project, previous?: Project) {
  const compact = JSON.stringify(project);
  if (fitsFile(compact)) return true;
  // 早期编辑器仅限制导入大小，超大的本地草稿应当允许逐步删减。
  return !!previous && bytes(compact) < bytes(JSON.stringify(previous));
}

export function projectJSON(project: Project) {
  const pretty = JSON.stringify(project, null, 2) + "\n";
  return fitsFile(pretty) ? pretty : JSON.stringify(project);
}
