// 快捷项只预填已有参数。旧工程和作者输入的同名文字不经此处。
export type WordCombination = { op: string; args: Record<string, string> };
const choices = new Map<string, WordCombination>();
function add(word: string, op: string, args: Record<string, string>) {
  choices.set(word, { op, args });
}

for (const role of ["防护", "治疗", "进攻", "非防护", "非治疗", "非进攻"]) {
  add(role + "玩家", "purpose", { group: "全部", role });
}
add("全体玩家", "purpose", { group: "全部", role: "全体" });
add("防护与治疗", "purpose", { group: "全部", role: "防护", also: "治疗", format: "仅职业" });
for (const [word, filter] of [["死亡的玩家", "死亡"], ["存活玩家", "存活"], ["附近玩家", "附近"]]) {
  add(word, "subject", { which: "未指定", filter, actor: "玩家" });
}
for (const [word, which, related, actor] of [
  ["该端玩家", "该", "端", "玩家"], ["本台玩家", "本", "台", "玩家"], ["本组玩家", "本", "组", "玩家"],
  ["目标玩家", "未指定", "目标", "玩家"], ["攻击目标", "未指定", "攻击", "目标"],
]) add(word, "subject", { which, related, actor });
for (const object of ["塔", "范围"]) {
  add(object + "内玩家", "inArea", { area: object, side: "内", pool: "玩家", format: "直接连用" });
}
for (const area of ["范围", "每座塔"]) {
  add(area + "内的玩家", "inArea", { area, side: "内", pool: "玩家" });
}
for (const actor of ["自身", "目标", "首领"]) {
  add(actor + "所在位置", "actorLocation", { actor, at: "所在位置" });
}
for (const object of ["塔", "对象", "区域"]) {
  const which = object === "区域" ? "未指定" : "该";
  add((which === "该" ? which : "") + object + "中心", "objectLocation", { which, object, at: "中心" });
}
for (const object of ["塔", "范围", "对象", "区域", "传送区", "直线"]) {
  add("该" + object, "selectedObject", { which: "该", object });
}
for (const feature of ["圆形", "扇形"]) {
  add("该" + feature + "范围", "selectedObject", { which: "该", feature, object: "范围" });
}
add("本次累计量", "sumValue", { when: "本次", quantity: "累计量" });
add("本轮命中次数", "sumValue", { when: "本轮", quantity: "次数", event: "命中" });
add("两塔", "counted", { n: "2", unit: "未指定", object: "塔" });
add("每座塔", "selectedObject", { which: "每座", object: "塔" });
add("每个对象", "selectedObject", { which: "每个", object: "对象" });
add("本塔", "selectedObject", { which: "本", object: "塔" });
for (const [which, actor] of [
  ["每名", "玩家"], ["该", "玩家"], ["其他", "玩家"], ["上一轮", "目标"],
  ["该", "目标"], ["该", "状态"], ["该", "实例"], ["该", "端"], ["该", "技能"], ["所有", "玩家"],
  ["对应", "首领"], ["该", "分身"], ["对应", "分身"],
]) add(which + actor, "subject", { which, actor });

for (const signal of ["状态", "状态图标"]) {
  add("自身的" + signal, "marker", { actor: "自身", signal });
}
for (const property of ["选取结果", "名单", "命中名单", "参与者名单", "记录", "层数", "累计值"]) {
  add("的" + property, "readPart", { property });
}
for (const actor of ["攻击", "状态", "技能", "对象"]) {
  add("对应" + actor, "subject", { which: "对应", actor });
}

export function combinationFor(word: string, allowed: string[]) {
  const combination = choices.get(word);
  return combination && allowed.includes(combination.op) ? combination : undefined;
}

for (const count of ["1", "2"]) {
  add("仇恨第 " + count + " 的玩家", "ranking", { order: "降序取第", property: "仇恨", count });
}

for (const feature of ["大型", "小型"]) {
  add(feature + "对象", "selectedObject", { which: "未指定", feature, object: "对象" });
}
add("场上所有对象", "selectedObject", { which: "所有", place: "场上", object: "对象" });
add("该板落点", "objectLocation", { which: "该", object: "板", at: "落点" });
for (const layout of ["北侧", "南侧", "东侧", "西侧", "边缘"]) {
  add("场地" + layout, "relativeLocation", { base: "场地", layout });
}
for (const event of ["受击", "命中", "参与", "承接", "持有"]) {
  add(event + "者", "membership", { event, format: "取身份" });
}
for (const [word, when, event] of [
  ["该承接者", "该", "承接"], ["该次参与者", "该次", "参与"], ["本次命中者", "本次", "命中"],
  ["每次判定的参与者", "每次判定", "参与"],
]) add(word, "membership", { event, when, format: "取身份" });
for (const when of ["未指定", "本轮"]) {
  add((when === "未指定" ? "" : when) + "未被选中的玩家", "membership", { when, state: "未", voice: "被动", event: "选中" });
}
add("已锁定的玩家", "membership", { state: "已", event: "锁定" });
add("本轮已有标记者", "membership", { when: "本轮", state: "已", event: "有", related: "标记", format: "取身份" });

add("目标所在方向", "toward", { point: "目标" });
for (const basis of ["正前方", "正后方"]) add("自身" + basis, "toward", { point: "自身", basis });
add("本组不重复，人数不足时不补选", "grouping", { group: "本组不重复", shortage: "不补选" });
for (const shortage of ["不补选", "仅取现有玩家"]) {
  add("人数不足时" + shortage, "grouping", { group: "未指定", shortage });
}
export const isCombinedWord = (word: string) => choices.has(word);

export const hasQualifier = (word: string) => /^(?:该|本|对应|每)/u.test(word);

export function wordChoices(words: string[], allowed: string[], current?: string, baseOnly = false) {
  return words.filter(word => word === current || (!(baseOnly && hasQualifier(word)) && (!isCombinedWord(word) || combinationFor(word, allowed))));
}
