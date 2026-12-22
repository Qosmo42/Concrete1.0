import { useState } from "react";
import type { Entity } from "./domain/model";
import type { RuleSource } from "./domain/ruleSearch";

const identity = (e: Entity) => e.kind + ":" + e.name;
type Chosen = Map<string, Entity>;

// 局部标识 e1 等会随所选条款变化。只在同一来源和当前草稿内按种类、原名找回目标 ID。
export function useRuleSession() {
  const [file, setFile] = useState<RuleSource>();
  const [recent, setRecent] = useState(new Map<string, Map<string, string>>());

  function reset() {
    setFile(undefined);
    setRecent(new Map());
  }

  function openFile(next?: RuleSource) {
    if (file) setRecent(previous => {
      const copy = new Map(previous);
      copy.delete(file.id);
      return copy;
    });
    setFile(next);
  }

  function remember(source: string, entities: Entity[], choices: Chosen) {
    if (!entities.length) return;
    setRecent(previous => {
      const next = new Map(previous);
      const records = new Map(previous.get(source));
      for (const entity of entities) {
        const target = choices.get(entity.id);
        if (target) records.set(identity(entity), target.id);
      }
      next.set(source, records);
      return next;
    });
  }

  function recall(source: string, entities: Entity[], choices: Chosen, directory: Entity[] = []) {
    const records = recent.get(source);
    if (!records) return;
    const candidates: Chosen = new Map();
    let renamed = false;
    for (const entity of entities) {
      if (choices.has(entity.id)) continue;
      const id = records.get(identity(entity));
      const target = directory.find(e => e.id === id && e.kind === entity.kind);
      if (!target) continue;
      candidates.set(entity.id, target);
      if (target.name !== entity.name) renamed = true;
    }
    // 全部同名时，现有的按原名匹配操作已经足够。
    return renamed ? candidates : undefined;
  }
  return { file, openFile, remember, recall, reset };
}
