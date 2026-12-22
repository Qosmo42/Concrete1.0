import type { EntityKind } from "./model";
import type { Vocabulary } from "./vocabulary";

export function entityTypes(words?: Vocabulary): readonly EntityKind[] {
  switch (words) {
    case "skills": return ["技能"];
    case "events": return ["技能", "信号", "对象", "状态"];
    case "labels": return ["信号", "状态", "对象"];
    case "scenes": case "positions": return ["地点"];
    case "members": return ["角色"];
    case "statuses": return ["状态"];
    case "people": case "pools": case "excludes": return ["角色", "对象"];
    case "relations": return ["对象", "技能", "角色", "状态", "信号"];
    case "actors": return ["角色", "对象", "状态", "技能"];
    case "places": case "anchors": return ["地点", "角色", "对象"];
    case "destinations": return ["地点", "角色", "对象", "状态", "技能"];
    case "targets": return ["对象", "地点", "技能", "状态"];
    case "regions": return ["对象", "地点"];
    case "objects": case "collections": return ["对象"];
    case "directions": return ["方向", "地点"];
    case "signals": return ["信号", "状态", "对象"];
    case "quantities": return ["数值"];
    default: return [];
  }
}
