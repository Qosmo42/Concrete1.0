import { combine, inRange, instance, object, on, ref, role, row, scene, scope, skill, state, subject, use } from "./factory";

const zone = object("残留区域");
const reaction = object("反应物");
const moving = object("落地物");
const first = object("武器甲");
const weapons = object("武器");
const pad = object("平台");
const tower = object("塔");
const entry = object("传送区");
const baseScene = scene("初始场地");
const otherScene = scene("替代场地");
const trap = use("objectScope", { object: use("selectedObject", { which: "该", object: tower }), time: "本轮" });
const atLanding = (face: string) => use("faceEvent", { face, object: moving, trigger: "选人时" });
const attack = { source: subject("对应", "首领"), point: use("objectLocation", { which: "该", object: moving, at: "落点" }) };
const thisZone = use("selectedObject", { which: "该", object: zone });
const thisEntry = use("selectedObject", { which: "该", object: entry });
const cone = { ...attack, angle: "45", precision: "约" };

export const space = [
  instance({
    id: "area_reaction", family: "位置与场地", title: "残留区域与属性反应",
    summary: "按技能属性留下同形区域，离开时附加状态，受另一属性命中时产生新对象。",
    rows: [
      row("object", "留下原范围", use("exceptSkill", { skill: skill("例外技能"), trigger: "发动时" }), {
        place: use("eventLocation"), object: use("sameArea", { unit: "片", object: zone }),
      }),
      row("contact", "离区附加状态", use("during", { actor: thisZone }), {
        actor: "玩家", event: "离开", region: thisZone,
        action: use("inflict", { target: subject("该", "玩家"), seconds: "15", status: state("离区状态") }),
      }),
      row("object", "属性命中转化", use("hitElement", { actor: thisZone, attribute: "水" }), {
        place: use("eventLocation", { which: "未指定", location: "命中区域" }), object: use("spawn", { object: reaction, unit: "个" }),
      }),
      row("area", "反应物结算", use("objectSkill", { object: reaction, skill: skill("连锁技能"), trigger: "发动时" }), {
        origin: use("selectedObject", { which: "该", object: reaction }), radius: "9",
        action: use("direct", { element: "无属性", target: inRange }),
      }),
      row("effect", "清除残留", use("skillTime", { skill: skill("清场技能"), trigger: "发动时" }), {
        action: use("removeAll", { object: zone }),
      }),
    ],
  }),
  instance({
    id: "landing_pattern", family: "位置与场地", title: "按落地朝向选择攻击",
    summary: "记录各物体的落点和朝向，按朝向设置距离排序、人数、形状与分摊。",
    scopes: [scope("perObject", { unit: "块", object: moving, right: "分配" }), scope("ties", {})],
    rows: [
      row("record", "记录预兆", use("eventTime", { moment: "落点预兆", when: "出现时" }), {
        owner: use("selectedObject", { which: "每块", object: moving }), value: use("twoSnapshots", { right: "物体朝向" }), alias: "本次预兆",
      }),
      row("effect", "朝向一", atLanding("向上"), { action: use("circleAt", { ...attack, power: "高伤害" }) }),
      row("effect", "朝向二", atLanding("横向"), { action: use("coneAt", { ...cone, share: "由扇形内玩家分摊" }) }),
      row("effect", "朝向三", atLanding("向下"), { action: use("coneAt", { ...cone, count: "4", method: "各发动" }) }),
    ],
  }),
  instance({
    id: "ordered_dash", family: "位置与场地", title: "多点布局与依次突进",
    summary: "在多边形顶点放置不同对象，按起始面向和旋转方向突进，到达指定对象时追加范围攻击。",
    scopes: [scope("route", { prefix: "下列条款仅追踪", collection: weapons, subject: "突进", object: first })],
    rows: [
      row("object", "生成整组", use("groupRun", { unit: "组", mode: "各自", trigger: "准备时" }), {
        place: use("vertices"), object: use("threeKinds", { first, second: object("武器乙"), third: object("武器丙"), unit: "把" }),
        alias: "本组对象",
      }),
      row("effect", "依次突进", use("cycleSkill", { group: "每组", skill: skill("突进技能") }), {
        action: use("aroundObjects", { object: weapons }),
      }),
      row("area", "到达后攻击", use("arrival", { object: first }), {
        origin: use("objectLocation", { which: "未指定", object: first, at: "的位置" }), radius: "8",
        action: use("eachDamage", { target: inRange, school: "物理打击" }),
      }),
    ],
  }),
  instance({
    id: "split_landing", family: "位置与场地", title: "击飞后场地分离与落点检查",
    summary: "先造成伤害与强制位移，再切分并移动场地，玩家落地时使用新区域判定。",
    rows: [
      row("effect", "受击与位移", use("plainTime", { trigger: "读条结束时" }), {
        action: combine(use("strike", { source: role("施法者"), school: "物理打击" }), "并且", use("displace", { point: "自身" })),
      }),
      row("effect", "切分平移", on(1, "结算后"), {
        action: combine(use("cut", { object: pad }), "接续", use("shift")),
      }),
      row("input", "检查落点", use("eventTime", { group: "本次", moment: "击飞", when: "期间" }),
        { actor: "受击者", event: "到达终点", action: use("landing", { object: pad }) }),
    ],
  }),
  instance({
    id: "scene_visibility", family: "位置与场地", title: "切换场地与信号可见性",
    summary: "分别选择切入和返回的条件、观察者与可见信号。隐藏期间仍保留状态。",
    rows: [
      row("vision", "切场后隐藏", use("switchScene", { object: tower, from: baseScene, to: otherScene }),
        { actor: subject("每名", "玩家"), signal: use("ownSignal"), visibility: "不可见" }),
      row("vision", "切回后显示", use("returnScene", { actor: subject("对应", "分身"), to: baseScene }),
        { actor: subject("每名", "玩家"), signal: use("ownSignal"), visibility: "可见" }),
    ],
  }),
  instance({
    id: "portal_contacts", family: "位置与场地", title: "定向传送与区域相消",
    summary: "在持有者脚下生成传送区，分别处理玩家进入和两个区域相接。可配置基准、方向和距离。",
    scopes: [scope("revision", { subject: "传送" })],
    rows: [
      row("object", "留下传送点", use("objectEvent", { object: object("方向状态"), event: "到期时" }), {
        place: use("location", { actor: "持有者", when: "当时" }), object: use("spawn", { unit: "个", object: entry }),
        life: use("coordinate"),
      }),
      row("contact", "触碰传送", use("during", { actor: entry, window: "有效期间" }), {
        actor: "玩家", event: "进入", region: thisEntry,
        action: use("warpFrom", { area: thisEntry, actor: subject("该", "玩家"), direction: "箭头方向",
          point: use("objectLocation", { which: "未指定", object: entry, at: "中心" }) }),
      }),
      row("contact", "区域相消", use("contactCount", { object: entry }), {
        actor: use("selectedObject", { which: "其中一个", object: entry }), event: "开始接触",
        region: use("selectedObject", { which: "另一个", object: entry }),
        action: use("removeSome", { n: "2", object: entry }),
      }),
    ], pending: [2, 3],
  }),
  instance({
    id: "element_rotation", family: "位置与场地", title: "多属性轮换与空区惩罚",
    summary: "限制初始排列、属性覆盖及相邻轮次。无人、单人和多人分开判定。",
    rows: [
      row("object", "初始布局", use("skillTime", { skill: skill("布置技能"), trigger: "开始时" }), {
        place: use("relativeLocation", { base: "场中", layout: "环形位置" }),
        object: use("objectState", { n: "9", unit: "座", object: tower }),
        life: use("distribute", { second: "冰", third: "雷", n: "3", unit: "座" }),
      }),
      row("effect", "逐轮激活", use("groupRun", { count: "3", mode: "中每", trigger: "激活时" }), {
        action: combine(use("activate", { n: "4", unit: "座", object: tower }), "接续", use("coverage", { n: "3" }),
          ["分句", use("cooldown", { unit: "座", object: tower })]),
      }),
      row("select", "区内取人", use("stateEvent", { each: "每座", object: tower, trigger: "判定时" }), {
        pool: "全员", target: use("zonePlayers", { when: "未指定", area: use("selectedObject", { which: "该", object: tower }), group: "玩家" }), alias: "本区承接者",
      }),
      row("count", "空区判定", on(3), { ref: ref(3), scope: trap, compare: "恰好", threshold: "0",
        yes: use("groupHit", { object: tower, element: "无属性" }),
        no: use("inheritedHit", { target: ref(3), object: tower }) }),
      row("count", "单人加重", on(3), { ref: ref(3), scope: trap, compare: "恰好", threshold: "1",
        yes: use("amplifyHit", { object: tower, target: ref(3) }) }),
    ], pending: [5],
    cases: [{ source: 3, input: 0, yes: [4] }, { source: 3, input: 1, yes: [5] }, { source: 3, input: 2, yes: [] }],
  }),
];
