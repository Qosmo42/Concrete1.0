import { combine, instance, object, on, ref, row, scope, signal, skill, state, subject, use } from "./factory";

const spreading = skill("扩散");
const mark = state("接触标记");
const prop = object("触发物");
const tower = object("塔");
const cage = object("牢笼");
const timed = object("初始标记");
const harmful = object("转化标记");
const first = signal("α");
const second = signal("β");
const curse = state("限制状态");
const chaser = use("byStatus", { status: state("控制状态"), pool: "玩家", format: "完整" });
const direction = object("定向标记");
const attack = skill("触发技能");

export const control = [
  instance({
    id: "contact_chain", family: "状态与控制", title: "扩散接触与解除连锁",
    summary: "同一个移动范围遇到物体和持有标记者时分别结算，解除标记还可引发后续事件。",
    rows: [
      row("status", "赋予标记", "施放时", { actor: "全员", op: "被附加", status: mark }),
      row("object", "生成扩散范围", use("actorTime", { actor: spreading, event: "开始时" }), {
        place: "场心", object: use("objectState", { unit: "道", feature: "向外扩张", object: object("环") }), alias: "扩散范围",
      }),
      row("contact", "接触触发物", use("during", { actor: spreading, window: "期间" }), {
        actor: use("subject", { which: "未指定", actor: ref(2) }), event: "开始接触", region: use("selectedObject", { object: prop }),
        action: combine(use("detonate", { object: prop }), "分句", use("direct", { target: use("subject", { filter: "附近" }), school: "未指定" }),
          ["接续", use("dualStatus", { first: state("易伤状态"), second: state("减益状态") })]),
      }),
      row("contact", "接触持有者", use("during", { actor: spreading, window: "期间" }), {
        actor: use("byStatus", { status: mark, pool: "玩家", format: "完整" }), event: "开始接触", region: use("subjectResult", { object: ref(2) }),
        action: combine(use("release", { status: mark, actor: subject("该", "玩家") }), "并且", use("derivedEvent")),
      }),
    ], pending: [3],
  }),
  instance({
    id: "solo_lock", family: "状态与控制", title: "单人承接与限时禁锢",
    summary: "按轮、按对象取唯一承接者。对象转化后，限制交互和移动并施加周期伤害。",
    scopes: [scope("capacity", { object: tower })],
    rows: [
      row("object", "独立生成", use("groupRun"), { place: use("relativeLocation"), object: use("spawn", { n: "4", object: tower }),
        life: use("independently", { object: tower }) }),
      row("select", "逐区锁定", use("objectEvent", { each: "每", object: tower }), {
        pool: use("inArea", { area: use("objectLocation", { which: "该", object: tower, at: "范围" }), pool: "玩家" }), method: "锁定", target: use("unique"), alias: "本区承接者",
      }),
      row("read", "转化与交互", on(2, "结算后"), { ref: ref(2), scope: use("objectScope", { object: use("selectedObject", { which: "该", object: tower }), time: "本轮", order: "时间在前" }),
        value: use("readPart", { property: "承接者" }), action: combine(use("convert", { object: tower, next: cage }),
          "分句", use("access", { actor: use("membership", { when: "该", event: "承接", format: "取身份" }), object: cage })) }),
      row("effect", "限制离开", use("during", { actor: cage }), {
        action: combine(use("restrictRegion", { actor: ref(2), object: cage }), "接续", use("ticks")),
      }),
    ], pending: [4],
  }),
  instance({
    id: "opposite_release", family: "状态与控制", title: "相反属性解除与到期惩罚",
    summary: "受到特定属性攻击时提前解除并发动技能。自然到期走另一条结算。",
    rows: [
      row("effect", "命中解除", use("hitElement", { method: "受到攻击", attribute: "相反" }), {
        action: combine(use("releaseInstance", { which: "该次", status: state("属性"), format: "状态类别" }),
          "同时", use("atSelf", { skill: skill("解除技能") })),
      }),
      row("effect", "到期结算", use("actorTime", { actor: subject("该", "状态"), event: "自然到期时" }), {
        action: combine(use("fullscreen", { skill: skill("到期技能"), method: "发动全屏攻击" }), "接续",
          use("applyLayers", { status: state("持续伤害") })),
      }),
    ],
  }),
  instance({
    id: "pair_tether", family: "状态与控制", title: "分组配对与断线留物",
    summary: "两类人群一一配对，按标记转化并连线。提前消失和断线端点独立结算。",
    scopes: [scope("transition", { prefix: "本例只追踪", object: tower })],
    rows: [
      row("effect", "建立配对", use("skillTime", { skill: attack, trigger: "赋予状态时" }), {
        action: combine(use("pairRoles", {
          groupA: use("purpose", { role: "防护", also: "治疗", format: "仅职业" }), groupB: use("purpose", { role: "进攻" }),
        }), "分句", use("pairLabels", { first, second })),
      }),
      row("effect", "提前消失", use("premature", { each: "任一", object: timed, side: "前" }), {
        action: use("fullscreen", { method: "发动全屏攻击", skill: skill("失败技能") }),
      }),
      row("effect", "到期转化", use("objectEvent", { object: timed, event: "自然到期时" }), {
        action: combine(use("convertKeeping", { next: harmful, duration: "18" }), "分句",
          use("linkPair", { first, second, line: object("配对连线") })),
      }),
      row("branch", "逐端判定", use("tetherEvent", { each: "每条", object: "连线" }), {
        condition: use("labeledEnd", { label: second }), yes: use("spawnAt", { actor: use("subject", { which: "该", related: "端" }), unit: "座", object: tower }),
      }),
    ],
  }),
  instance({
    id: "heal_release", family: "状态与控制", title: "治疗限制与回满解除",
    summary: "给持有者附加恢复限制，回满体力时解除该实例，持续至自然到期则受伤。",
    rows: [
      row("status", "治疗限制", use("eventTime", { group: "未指定", moment: "状态", when: "施加时" }), {
        actor: use("subject", { related: "目标" }), op: "被附加", status: curse, behavior: use("changeAttribute"),
      }),
      row("effect", "回满解除", use("actorTime", { actor: "持有者", event: "当前 HP 恢复至上限时" }),
        { action: use("releaseInstance", { status: curse }) }),
      row("effect", "自然到期", use("actorTime", { actor: curse, event: "自然到期时" }),
        { action: use("bySkill", { target: "持有者", skill: skill("到期技能") }) }),
    ], pending: [1],
  }),
  instance({
    id: "forced_chase", family: "状态与控制", title: "强制追逐与定向攻击",
    summary: "排除自身后按距离选取追逐对象。起始目标与每次攻击朝向分开设置。",
    rows: [
      row("select", "选定追逐对象", use("actorTime", { actor: chaser, event: "开始追逐时" }), {
        pool: use("friends"), target: use("distanceOrder", { point: chaser }), alias: "起始目标",
      }, "身份"),
      row("effect", "强制追逐", on(1), { action: combine(use("chase", { actor: chaser, target: ref(1) }),
        "分句", use("attackWhen", { target: use("subject", { related: "攻击", actor: "目标" }) })) }),
    ], pending: [1],
  }),
  instance({
    id: "direction_lock", family: "记录与回放", title: "记录朝向与固定方向生成",
    summary: "从持有物取方向，沿快照生成对象，可指定后续是否随玩家面向改变。",
    rows: [
      row("record", "取得方向", use("actorTime", { actor: object("计时物"), event: "到期时" }), {
        owner: use("attached", { actor: subject("该", "玩家"), object: direction }), value: use("feature", { object: object("指针") }), alias: "记录方向",
      }),
      row("read", "沿记录生成", on(1), { ref: ref(1), scope: use("actorScope", { actor: subject("该", "玩家") }),
        value: use("readNamed", { prefix: "记录的", result: ref(1) }),
        action: combine(use("spawnAlong", { object: tower, unit: "座" }), "分句", use("orientation", { actor: "玩家" })) }),
    ], pending: [2],
  }),
];
