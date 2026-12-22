import { combine, inRange, instance, object, on, ref, role, row, scene, scope, skill, use } from "./factory";

const burst = skill("连续攻击");
const flame = skill("直线技能");
const rock = object("落点物");
const caster = role("施法者");
const body = object("复制体");
const moving = object("球体");
const initial = use("selectedObject", { which: "未指定", feature: "初始", object: moving });
const currentInitial = use("selectedObject", { which: "本", feature: "初始", object: moving });
const reaction = skill("接触技能");
const array = object("发射点");
const firstValue = use("readNamed", { result: ref(1) });
const origin = use("eventLocation", { which: "该批", unit: "每个", location: "落点" });

export const records = [
  instance({
    id: "position_bursts", family: "记录与回放", title: "连续取点与原位爆发",
    summary: "多次记录每个人的位置，随后以每个记录点为中心，重新检查范围内的玩家。",
    rows: [
      row("effect", "连续取点", use("cycleSkill", { group: "每批", skill: burst }), {
        action: use("seriesRecord", { actor: "全员", precision: "约", seconds: "2" }),
      }),
      row("area", "原位爆发", use("repeatedSkill", { period: "各次", skill: burst, trigger: "判定时" }), {
        origin: use("eventLocation", { unit: "每个", location: "记录位置" }), radius: "6", action: use("hitRegion"),
      }),
    ],
  }),
  instance({
    id: "line_sequence", family: "记录与回放", title: "末击增强与多组线段抽取",
    summary: "连续打击结束后，组合全选和不重复抽取的线段。按预兆延迟触发直线攻击。",
    rows: [
      row("effect", "连续打击", "咏唱结束时", {
        action: combine(use("repeatedDamage", { school: "物理斩击" }), "接续", use("hitModifier")),
      }),
      row("effect", "记录线段", on(1, "结算后", "的末击"), { action: use("multiRecord") }),
      row("effect", "沿轨迹发动", use("objectOffset", { actor: object("轨迹"), precision: "约", seconds: "6" }), {
        action: use("tracedLine", { object: object("轨迹"), element: "无属性" }),
      }),
    ], pending: [1],
  }),
  instance({
    id: "trace_range", family: "记录与回放", title: "逐击分摊与原范围追击",
    summary: "按仇恨发动直线，每击保存完整范围。追击读取对应一次的区域，不锁定先前参与者。",
    rows: [
      row("effect", "直线分摊", use("hitWindow", { group: "每组", trigger: "发动时" }), {
        action: use("lineToward", { target: use("ranking", { property: "仇恨", order: "降序取第", count: "1" }), width: "6", element: "火" }),
      }),
      row("record", "保存范围", on(1, "同时", "每击"), {
        owner: use("selectedObject", { which: "该次", object: "直线" }), value: "完整范围", alias: "本击范围",
      }, "范围"),
      row("read", "原地追击", use("repeatedSkill", { period: "各自", skill: skill("追击技能"), trigger: "判定时" }), {
        ref: ref(2), scope: "对应一击", value: use("readNamed", { result: ref(2) }),
        action: use("repeatRegion", { element: "火" }),
      }),
    ], pending: [3],
  }),
  instance({
    id: "paired_array", family: "记录与回放", title: "双向生成与配对发射",
    summary: "在两个方位依次布置发射点，按批配对并按出现顺序发射。",
    rows: [
      row("effect", "生成与配对", use("eventTime", { group: "每组", moment: "阵列", when: "出现时" }), {
        action: combine(use("across", { n: "4", object: array }), "接续", use("pairBy")),
      }),
      row("effect", "成对发射", use("eventTime", { group: "每组", moment: "阵列", when: "发动时" }), {
        action: combine(use("processGroups", { n: "4", unit: "对", object: array }), "接续", use("parallelLine", { element: "火" })),
      }),
    ],
  }),
  instance({
    id: "exclude_trigger", family: "选人与分摊", title: "排除锁定名单与命中引爆",
    summary: "先锁定一组玩家，在剩余候选中另选目标。结算后按最初名单取点，物体被技能命中时引爆。",
    scopes: [scope("firstRounds", { prefix: "仅列", subject: skill("落点技能"), left: "取值", action: flame, result: "命中" })],
    rows: [
      row("select", "锁定名单", use("roundRange", { trigger: "点名时" }), {
        pool: "全员", method: "锁定", target: use("distanceOrder", { point: caster, count: "2" }), alias: "本轮锁定目标",
      }),
      row("select", "排除后另选", use("repeatedSkill", { period: "本轮", skill: flame, trigger: "选人时" }), {
        pool: use("purpose", { role: "非防护" }), exclude: use("namedList", { list: ref(1) }), method: "随机选出", target: use("quantity"), alias: "直线目标",
      }),
      row("effect", "定向分摊", use("repeatedSkill", { period: "本轮", skill: flame, trigger: "发动时" }), {
        action: use("lineToward", { target: ref(2), element: "火" }),
      }),
      row("read", "从原名单取点", on(3, "结算后"), { ref: ref(1), scope: "本轮", value: use("lockedCount"),
        action: combine(use("takeSnapshots"), "分句", use("spawnEach", { unit: "颗", object: rock })) }),
      row("area", "命中引爆", use("hitObject", { object: rock, skill: flame }), {
        origin: use("selectedObject", { which: "该", object: rock }), radius: "6",
        action: combine(use("strikeRegion", { target: inRange, element: "火" }), "随后", use("removeThis", { object: rock })),
      }),
    ],
  }),
  instance({
    id: "delayed_snapshot", family: "记录与回放", title: "按批取点与逐次延迟",
    summary: "另行锁定距离目标，全员多次取点，每一批从自己的取点时刻分别延迟。",
    rows: [
      row("select", "距离锁定", use("skillTime", { skill: skill("起始技能"), trigger: "读条开始时" }), {
        pool: "全员", method: "锁定", target: use("distanceOrder", { point: caster, count: "4" }), alias: "起始目标",
      }),
      row("repeat", "记录各批位置", use("nthMoment", { group: "本轮", unit: "次", moment: "取点" }), {
        interval: "2", counts: "3", action: use("eachRecord", { actor: "全员" }), alias: "本批落点",
      }, "位置"),
      row("area", "按批引爆", on(2, "延迟", use("eventPart", { stage: "每次", moment: "取点" }), "4"),
        { origin, radius: "6", action: use("strikeRegion", { target: inRange, element: "火" }) }),
    ],
  }),
  instance({
    id: "replay_order", family: "记录与回放", title: "按出现顺序分批重现",
    summary: "记录各对象的受击类型和出场次序，截取前几项重放。另行判断指定攻击是否有人参与。",
    rows: [
      row("record", "逐个保存", use("objectEvent", { object: body, event: "复制时" }), {
        owner: use("relativeOwner", { which: "该", object: body }), value: use("orderedValue", { which: "该", object: body }),
        alias: "本对象记录",
      }),
      row("read", "分批重现", use("sceneEvent", { n: "4", scene: scene("回放场地"), skill: skill("回放技能"), trigger: "发动时" }), {
        ref: ref(1), scope: use("objectScope", { object: use("selectedObject", { which: "各", object: body }) }), value: firstValue,
        action: combine(use("replayByOrder", { object: body }), "分句", use("takeSlice", { n: "4", object: body })),
      }),
      row("branch", "检查参与者", use("replayAt", { skill: skill("被复制技能") }), {
        condition: use("areaParticipants", { object: body }), yes: use("distributeHit", { members: use("membership", { when: "该次", event: "参与", format: "取身份" }) }),
        no: use("fullscreen", { skill: skill("失败技能"), method: "发动全屏攻击" }),
      }),
    ],
  }),
  instance({
    id: "replay_delta", family: "记录与回放", title: "首次接触与相对时间回放",
    summary: "分开记录初始对象和移动对象。首次触发时暂停，按每个来源首次交互的相对时间回放。",
    rows: [
      row("contact", "接触释放", use("during", { actor: moving, window: "移动期间" }), {
        actor: "玩家", event: "开始接触", region: use("selectedObject", { object: moving, feature: "非初始" }),
        action: use("namedAttack", { share: "可分摊", skill: reaction }),
      }),
      row("branch", "首次停留", on(1), {
        condition: use("firstTrigger", { object: moving, skill: reaction }), yes: use("pause", { object: moving }),
      }),
      row("record", "记录相对时刻", use("objectInteraction", { object: initial, stage: "每次" }), {
        owner: use("selectedObject", { which: "该次", feature: "被吞噬的", object: moving }),
        value: use("deltaValue", { object: currentInitial, event: "吞噬" }), alias: "交互记录",
      }),
      row("read", "回放攻击", use("actorTime", { actor: initial, event: "被激活时" }), {
        ref: ref(3), scope: use("objectScope", { object: currentInitial, time: "各次" }),
        value: use("readNamed", { result: ref(3) }), action: use("replayOffset"),
      }),
    ], pending: [2],
  }),
];
