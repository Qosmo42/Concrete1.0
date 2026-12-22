import { key } from "./domain/model";
import { visibleSlots } from "./domain/ruleTerms";
import { boundRanges, mentionsOf } from "./domain/entities";
import type { Vocabulary } from "./domain/vocabulary";
import { fitsFile } from "./domain/projectFile";
import { parseRules, type RuleSet } from "./domain/rules";

const prefix = "mmw:rules:1:";
export type Bookmark = { id: string; rules: RuleSet };
export const isRuleKey = (key: string) => key.startsWith(prefix);

// 下拉词表只共享用户收藏中未绑定的短语。实体、名单与宏仍通过显式复用处理。
export function savedTerms(items: Bookmark[]) {
  const result = new Map<Vocabulary, Set<string>>();
  for (const { rules } of items) for (const c of rules.clauses) {
    for (const slot of visibleSlots(c)) {
      const { words, text } = slot;
      if (!words || words === "aliases" || !text.trim() || text.length > 64 || /[「」\r\n]/u.test(text)) continue;
      if (mentionsOf(slot).length || boundRanges(slot).length) continue;
      if (!result.has(words)) result.set(words, new Set());
      result.get(words)!.add(text);
    }
  }
  return result;
}

export function ruleJSON(rules: RuleSet) {
  const checked = parseRules(rules);
  const pretty = JSON.stringify(checked, null, 2) + "\n";
  if (fitsFile(pretty)) return pretty;
  const compact = JSON.stringify(checked);
  if (!fitsFile(compact)) throw Error("规则超过 4 MiB，请减少选中的条款。");
  return compact;
}

export function saveRule(rules: RuleSet, storage?: Storage) {
  const id = key();
  const body = ruleJSON(rules);
  try {
    (storage ?? localStorage).setItem(prefix + id, body);
  } catch {
    throw Error("无法保存到本机收藏。请检查存储空间或下载规则文件。");
  }
  return id;
}

// 收藏与工程草稿分开存放。浏览复用库时只解析作者主动收藏的独立快照。
export function bookmarks(storage?: Storage) {
  const items: Bookmark[] = [];
  let bad = 0;
  try {
    const store = storage ?? localStorage;
    for (let i = 0; i < store.length; i++) {
      const name = store.key(i);
      if (!name || !isRuleKey(name)) continue;
      try {
        const rules = parseRules(JSON.parse(store.getItem(name) ?? ""));
        items.push({ id: name.slice(prefix.length), rules });
      } catch {
        bad++;
      }
    }
  } catch {
    return { items, error: "无法读取本机收藏，仍可从文件复用。" };
  }
  items.sort((a, b) => a.rules.label.localeCompare(b.rules.label, "zh-CN"));
  return { items, error: bad ? `${bad} 份收藏无法解析，已保留原记录。` : "" };
}

export function forgetRule(item: Bookmark, storage: Storage = localStorage) {
  const name = prefix + item.id;
  if (storage.getItem(name) !== ruleJSON(item.rules)) throw Error("收藏已更改，请重新打开复用库。");
  storage.removeItem(name);
}
