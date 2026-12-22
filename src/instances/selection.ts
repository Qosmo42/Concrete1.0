import { combine, instance, object, on, ref, role, row, scene, scope, skill, state, subject, use } from "./factory";

const caster = role("施法者");
const tower = object("承接区");
const penalty = skill("失败技能");
const jail = state("牢笼");
const size = use("objectScope", { object: use("selectedObject", { which: "本", object: tower }) });
const formation = object("场上标记");
const bySize = (feature: string) => use("selectedObject", { which: "未指定", feature, object: formation });
const large = bySize("大");
const center = use("selectedObject", { which: "未指定", object: tower, place: scene("场心") });
const target = ref(1);
const shot = use("plainTime", { trigger: "读条结束时" });

export const selection = [
  instance({
    id: "round_share", family: "选人与分摊", title: "多轮承接与逐击分摊",
    summary: "每轮叠层并生成承接区。每击重取参与者，人数不足触发惩罚。",
    rows: [
      row("status", "轮前强化", use("rounds", { rounds: "3", trigger: "准备时" }), {
        actor: caster, op: "获得", amount: use("layers"), status: state("强化状态"),
        behavior: use("modify", { rate: "10" }),
      }),
      row("object", "生成承接区", on(1, "同时", use("linkedStatus")), {
        place: "场心", object: use("circle", { object: tower, radius: "4" }), alias: "本轮承接区",
      }),
      row("repeat", "逐击选取", use("moment", { period: "每轮" }), {
        interval: "2", counts: "5，6，7", action: use("gather", { area: ref(2), members: use("purpose") }), alias: "本击参与者",
      }),
      row("count", "分摊与缺员", on(3, "同时", "的每次判定"), {
        ref: ref(3), scope: "本次判定", compare: "至少", threshold: "1",
        yes: use("share", { members: ref(3), element: "火属性" }),
        no: use("castDamage", { source: caster, skill: penalty, scale: "高额", element: "火属性" }),
      }),
    ],
    cases: [{ source: 3, input: 1, yes: [4] }, { source: 3, input: 0, yes: [] }],
  }),
  instance({
    id: "quota_split", family: "选人与分摊", title: "承接人数的三路分支",
    summary: "人数不足时另抓人，足额时全选，超员时从原名单抽取。",
    rows: [
      row("select", "取得区域名单", use("actorTime", { actor: center, event: "判定时" }), {
        pool: "全员", target: use("zonePlayers", { area: tower, group: subject("所有", "玩家") }), alias: "区域内玩家",
      }),
      row("count", "缺额时另选", on(1), { ref: target, scope: "本次", compare: "不足", threshold: "2",
        yes: combine(use("fullscreen", { skill: penalty }), "并且", use("catchRandom", { location: jail })) }),
      row("count", "足额时全选", on(1), { ref: target, scope: "本次", compare: "恰好", threshold: "2",
        yes: use("catchList", { list: target, location: jail }) }),
      row("count", "超员时抽取", on(1), { ref: target, scope: "本次", compare: "超过", threshold: "2",
        yes: use("catchSome", { list: target, location: jail }) }),
      row("status", "限制行动", use("caught", { actor: "玩家", place: jail }), {
        actor: subject("该", "玩家"), op: "被附加", status: jail, duration: use("duration", { seconds: "59" }),
        behavior: combine(use("disable"), "并且", use("ongoing")),
      }),
    ], pending: [2],
    cases: [{ source: 1, input: 1, yes: [2] }, { source: 1, input: 2, yes: [3] }, { source: 1, input: 3, yes: [4] }],
  }),
  instance({
    id: "threat_centers", family: "选人与分摊", title: "仇恨排序与多目标攻击",
    summary: "选出仇恨前几人，再以各自为中心判定范围。",
    rows: [
      row("select", "仇恨选人", use("moment", { period: "本次", trigger: "选人时" }), {
        pool: "全员", target: use("aggro", { count: "2" }), alias: "仇恨目标",
      }),
      row("read", "分别攻击", use("eventTime", { group: "未指定", moment: "攻击" }), {
        ref: target, scope: "本次", value: use("readPart"), action: use("centers"),
      }),
    ], pending: [2],
  }),
  instance({
    id: "formation_split", family: "选人与分摊", title: "按场上配置切换分摊或分散",
    summary: "记录两种数量配置。再次可选中时，按记录选择攻击对象和分配方式。",
    scopes: [scope("party", { n: "2" })],
    rows: [
      row("record", "记录配置", use("actorTime", { actor: caster, event: "变为不可选中前" }), {
        owner: use("actorLocation", { actor: caster, at: "周围" }), alias: "本次配置",
        value: use("configuration", { object: formation, first: large, second: bySize("小") }),
      }),
      row("read", "按配置分流", use("actorTime", { actor: caster, event: "恢复可选中后" }), {
        ref: target, scope: use("singleScope"), value: use("readNamed", { prefix: "记录的", result: target }),
        action: use("typeBranch", { kind: large, yes: "分摊", others: subject("每名", "玩家") }),
      }),
    ],
  }),
  instance({
    id: "double_quota", family: "选人与分摊", title: "双区独立验人与超员抽取",
    summary: "逐区判定人数是否合规，超员时另抽取成员改变状态档数。两条判定可并存。",
    scopes: [scope("eligible", {}), scope("quota", { prefix: "下列条款只判" })],
    rows: [
      row("object", "成对生成", use("rounds", { rounds: "8", trigger: "准备时" }), {
        place: use("relativeLocation"), object: use("spawn", { n: "2", object: tower }),
        life: use("twinAngle", { object: tower }),
      }),
      row("select", "逐区取人", use("objectSkill", { each: "每座", object: tower, link: "的", skill: skill("区域技能"), trigger: "判定时" }),
        { pool: "全员", target: use("hitPlayers"), alias: "本区命中者" }),
      row("count", "检查人数", on(2), { ref: ref(2), scope: size, compare: "恰好", threshold: "2",
        yes: use("skipObjectCast", { scope: "本", object: tower, skill: penalty }), no: use("fullscreen", { skill: penalty }) }),
      row("count", "超员另选", on(2), { ref: ref(2), scope: size, compare: "至少", threshold: "3",
        yes: combine(use("sampleList", { list: ref(2) }), "接续", use("changeTier", { status: state("分档状态") })) }),
    ], pending: [4],
    cases: [{ source: 2, input: 3, yes: [4] }, { source: 2, input: 2, yes: [3] }, { source: 2, input: 1, yes: [] }],
  }),
  instance({
    id: "distance_chase", family: "选人与分摊", title: "远端抽选与连续追击",
    summary: "从远端人群随机锁定，逐击跟随当前位置，命中后保留独立区域。",
    rows: [
      row("select", "远端抽取", shot, { pool: use("distanceOrder", { point: caster, order: "最远", count: "4" }),
        method: "随机锁定", target: use("quantity", { n: "2" }), alias: "连击目标" }),
      row("read", "连续追踪", use("series", { n: "6", trigger: "判定时" }), { ref: target, scope: use("singleScope", { which: "本次施放" }),
        value: use("lockedCount"), action: combine(use("followPositions", { element: "火" }), "分句", use("strikeInterval")) }),
      row("object", "命中处残留", use("repeatedSkill", { period: "每次", skill: skill("追击技能"), trigger: "命中时" }), {
        place: use("eventLocation", { which: "各", location: "命中位置" }),
        object: use("persistence", { object: object("伤害区") }),
      }),
    ], pending: [3],
  }),
  instance({
    id: "closest_cones", family: "选人与分摊", title: "多来源独立选人与扇形攻击",
    summary: "按标记生成多个来源，从各自位置独立取人并朝各自目标攻击。",
    rows: [
      row("object", "按标记生成", use("markedEvent", { each: "每把", attribute: "风", object: object("武器"), trigger: "结算后" }), {
        place: use("objectLocation", { which: "该", object: object("武器") }),
        object: use("circle", { unit: "个", object: object("发射物") }),
      }),
      row("select", "逐个选人", use("objectDelay", { object: object("武器"), target: object("发射物") }), {
        pool: "全员", target: use("nearestOwn"), alias: "各自目标",
      }),
      row("read", "分别发动", on(2), { ref: ref(2), scope: use("objectScope", { object: use("selectedObject", { which: "各", object: object("发射物") }) }),
        value: use("readPart", { property: "名单" }), action: use("fromObjects", { object: object("发射物"), element: "风" }) }),
    ],
  }),
];
