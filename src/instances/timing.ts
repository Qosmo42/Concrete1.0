import { combine, instance, object, on, ref, role, row, scene, scope, skill, state, subject, use } from "./factory";

const caster = role("施法者");
const shift = skill("转场动作");
const hit = skill("回归技能");
const endAttack = skill("终结技能");
const history = ref(1);
const context = use("readPart", { property: "选取结果" });
const attribute = "物理打击";
const impact = row("effect", "全体打击", use("moment"), { action: use("sourceDamage", { source: caster, school: attribute }) });
const restore = (from: number) => row("effect", "恢复场地", on(from), {
  condition: use("afterAction", { event: shift }),
  action: use("resetField", { scene: scene("初始地面"), actor: caster }),
});


export const timing = [
  instance({
    id: "two_attacks", family: "时序与变化", title: "两种攻击轮内互补",
    summary: "出现指定对象后在两种攻击中选一，第二次按本轮首次记录取另一种。",
    rows: [
      row("select", "首项攻击", use("afterEvent", { actor: object("前置物"), moment: "扇形", trigger: "发动时" }),
        { pool: use("pairOfAttacks", { firstShape: "扇形" }), target: use("counted", { unit: "种", suffix: "发动" }), alias: "首项攻击" }, "其他"),
      row("read", "补足另一项", use("numberedEvent", { group: "本轮", n: "2", unit: "次", moment: "扇形", trigger: "发动时" }),
        { ref: history, scope: "本轮", value: use("readPart", { property: "类型" }), action: use("oppositeKind") }),
    ],
  }),
  instance({
    id: "two_choices", family: "时序与变化", title: "两次施放交替选物",
    summary: "首次从两种对象中选择，第二次读取首次的选择并使用另一种。",
    rows: [
      row("select", "首次选取", use("moment", { period: "首次", trigger: "施放时" }), {
        pool: use("pairOfKinds", { first: object("对象甲"), second: object("对象乙"), category: object("武器") }),
        target: use("quantity", { unit: "种" }), alias: "首轮对象",
      }, "对象"),
      row("read", "次轮互补", use("nthMoment", { group: "未指定", n: "2", unit: "次", moment: "施放" }), {
        ref: history, scope: "首轮", value: context, action: use("oppositeKind", { action: "使用", type: object("武器") }),
      }),
    ],
  }),
  instance({
    id: "reset_scene", family: "时序与变化", title: "全体打击与条件复原",
    summary: "每次咏唱结算伤害，仅在指定动作之后同时恢复场地和目标属性。",
    rows: [impact, restore(1)],
  }),
  instance({
    id: "lose_platform", family: "位置与场地", title: "移除平台与复用复原事件",
    summary: "按面向锁定平台，延迟改变站立条件。自带可改的打击与复原条款，区分复用与同一次判定。",
    rows: [
      row("select", "锁定平台", use("skillTime", { skill: skill("选台技能"), trigger: "读条开始时" }), {
        pool: use("counted", { unit: "台", n: "2" }), method: "锁定", target: use("facing", { actor: caster, object: object("平台") }),
        alias: "被选平台",
      }, "对象"),
      row("effect", "改变站立条件", use("offset", { base: "读条开始", precision: "约", seconds: "8" }), {
        action: combine(use("standable", { object: history }), "接续", use("leftBehind", { object: object("平台") })),
      }),
      row("reuse", "复用打击", use("afterSkill", { moment: shift, skill: hit, trigger: "读条结束时" }), { ref: ref(5) }),
      row("see", "指向复原判定", "", { ref: ref(6), scope: use("afterScope", { event: shift }) }),
      impact, restore(5),
    ],
  }),
  instance({
    id: "hp_shift", family: "时序与变化", title: "设定体力并切换场地",
    summary: "在技能结算时设定目标当前体力，同时切换场地外观。",
    rows: [
      row("effect", "体力赋值", use("skillTime", { skill: skill("转场技能"), trigger: "结算时" }), { action: use("setHP") }),
      row("effect", "改变场地", on(1), { action: use("appearance", { look: "风场" }) }),
    ],
  }),
  instance({
    id: "hit_shift", family: "时序与变化", title: "延迟打击并切换场地",
    summary: "从咏唱结束起计时，延后打击全员，同时更换场地。",
    rows: [
      row("effect", "转场打击", use("offset", { precision: "约" }), { action: use("damage", { school: attribute }) }),
      row("effect", "改变场地", on(1), { action: use("appearance", { look: "火场" }) }),
    ],
  }),
  instance({
    id: "simultaneous", family: "时序与变化", title: "形态切换与并行计时",
    summary: "在改变形态的同时保留另一事件的计时，可切换并行、同步起止或依次处理。",
    rows: [
      row("effect", "形态切换", use("skillTime", { skill: skill("变身技能"), trigger: "施放时" }),
        { action: combine(use("transform", { actor: caster }), "分句", use("overlap", { skill: skill("并行技能") })) }),
    ],
  }),
  instance({
    id: "enrage", family: "时序与变化", title: "指定轮次后的终结咏唱",
    summary: "追踪前置技能的轮次，随后开始独立咏唱，在咏唱结束时结算。",
    rows: [
      row("effect", "开始终结咏唱", use("nthSkill", { n: "3", skill: skill("前置技能"), trigger: "结束后" }),
        { action: use("beginCast", { source: caster, skill: endAttack }) }),
      row("effect", "咏唱结束", use("skillTime", { skill: endAttack }), { action: use("death") }),
    ],
  }),
  instance({
    id: "accumulation", family: "触发与计算", title: "逐实例累计与分支伤害公式",
    summary: "按状态实例累计数值，依据标记选择带下限的差值或固定倍数。",
    scopes: [scope("occurrence", { prefix: "只判", trigger: skill("前置技能"), action: skill("结算技能") })],
    rows: [
      row("record", "逐个累计", use("instanceEvent", { each: "每个", status: state("累计状态"), trigger: "到期时" }),
        { owner: subject("该", "实例"), value: use("sumValue"), alias: "本次累计量" }, "数值"),
      row("branch", "选择公式", on(1), {
        condition: use("marked", { object: object("球体"), label: "问号" }),
        yes: use("difference", { actor: subject("该", "实例"), skill: skill("结算技能"), floor: "0", base: "66999", factor: "10", x: history }),
        no: use("product", { factor: "10", x: history }),
      }),
    ], pending: [1],
  }),
];
