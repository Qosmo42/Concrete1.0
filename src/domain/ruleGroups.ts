import type { Clause, Kind } from "./model";
import { templates, type Field } from "./templates";

type Group = Field & { anchor: string; members: readonly string[]; detail: string };

// 这里只组合已有的数值和枚举，不暗含来源副本的实体、动作、时点或名单。
const groups: Partial<Record<Kind, Group>> = {
  area: {
    key: "geometry", anchor: "shape", label: "形状和尺寸",
    members: ["shape", "radius", "inner", "outer", "angle", "width", "length"],
    detail: "只替换形状及对应尺寸。保留本条的原点、朝向和范围内效果。扇形或直线需核对朝向。",
  },
  repeat: {
    key: "cadence", anchor: "interval", label: "间隔和次数", members: ["interval", "counts"],
    detail: "只替换判定间隔与每轮次数。保留本条的首次判定时点、每次效果和结果名。",
  },
  count: {
    key: "headcount", anchor: "compare", label: "人数判定条件", members: ["compare", "threshold"],
    detail: "只替换比较方式和人数。保留本条的名单、发生范围与两个分支，已有判例会重新试算。",
  },
};

export function ruleGroup(kind: Kind) {
  return groups[kind];
}

export function groupFields(c: Clause, key: string) {
  const group = ruleGroup(c.kind);
  if (!group || group.key !== key) return;
  return templates[c.kind].fields.filter(f => group.members.includes(f.key) && (!f.visible || f.visible(c.values)));
}

export function describeGroup(c: Clause, fields: Field[]) {
  return fields.map(f => {
    const value = c.values[f.key] || "待填";
    if (f.options) return value;
    return f.label + " " + value + (f.unit ? " " + f.unit : "");
  }).join(" · ");
}
