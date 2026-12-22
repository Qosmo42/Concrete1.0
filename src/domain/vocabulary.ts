import { activeParameter } from "./parameters";
import { operations } from "./operations";
import { basis } from "./concepts/primitives";
import { isCombinedWord } from "./wordCombinations";
import { allAtoms, type Clause, type Entity, type EntityKind, type Index } from "./model";

const people = [
  "全员", "全体玩家", "每名玩家", "附近玩家", "受击者", "目标玩家", "该承接者", "该端玩家", "防护与治疗", "该次参与者", "攻击目标", "存活玩家", "玩家", "目标", "该玩家", "持有者", "自身", "命中者", "本次命中者", "参与者",
  "范围内的玩家", "范围内玩家", "塔内玩家", "承接者", "本台玩家", "本组玩家", "防护玩家", "治疗玩家", "进攻玩家",
  "非防护玩家", "非治疗玩家", "非进攻玩家", "仇恨第 1 的玩家", "仇恨第 2 的玩家",
];
const actors = ["首领", "分身", "牢笼", ...people, "来源", "该对象", "每个对象", "每座塔", "该分身", "该塔", "该区域", "该状态", "该技能", "对应首领", "对应分身", "端", "实例", "技能", "该实例", "本塔", "该目标", "该端", "攻击", "状态", "扩散"];
const objects = ["塔", "板", "范围", "标记", "传送区", "魔法阵", "分身", "球体", "连线", "细胞", "彗星", "牢笼", "漩涡", "环", "扇形", "圆形", "直线", "环形", "武器", "兵器", "平台", "伤害区", "区域", "阵列", "对象", "球", "实例", "方向状态", "标记物", "部位", "大型对象", "小型对象", "触发物", "施法物"];
const places = ["场心", "场地北侧", "场地南侧", "场地东侧", "场地西侧", "自身所在位置", "目标所在位置",
  "首领所在位置", "当前位置", "记录位置", "该塔中心", "该对象中心", "场地边缘"];
const regions = ["范围", "该范围", "线", "扇形", "塔", "该塔", "每座塔", "当前范围", "记录的范围", "该区域", "该传送区", "该对象", "该直线", "该圆形范围", "该扇形范围"];
const bearings = ["正北", "东北", "正东", "东南", "正南", "西南", "正西", "西北"];
const directions = [...bearings, "自身正前方", "自身正后方", "场心", "目标所在方向", "此方向", "北侧", "东侧", "南侧", "西侧", "输入方向", "记录方向", "箭头方向"];
const statuses = ["增伤", "易伤", "受伤加重", "魔法易伤", "物理易伤", "持续伤害", "加速度炸弹", "标记", "冰面", "水牢", "无法移动", "无敌"];
const times = ["咏唱开始时", "咏唱结束时", "施放时", "点名时", "判定时", "命中时", "结算时", "准备时", "出现时",
  "消失时", "开始时", "结束时", "状态生效时", "状态到期时", "状态解除时", "接触时", "离开时", "到达时", "死亡时", "复活时"];
const values = ["当前位置", "当时的位置", "身份", "当前面向", "完整范围", "命中名单", "参与者名单", "当前 HP", "当前层数", "累计值", "出现次序", "受击类型", "落点", "物体朝向", "板面朝向", "类型", "方向", "标记", "颜色"];

export const vocab = {
  people, actors, objects, places, regions, directions, statuses, times, values,
  collections: [...objects, "两塔"],
  destinations: [...new Set([...places, ...actors])],
  targets: [...new Set([...objects, ...regions, "攻击", "状态", "技能", "对应攻击", "对应状态", "对应技能", "对应对象"])],
  positions: ["未指定", "场心", "场上", "西侧", "东侧", "北侧", "南侧", "东北侧", "东南侧", "西南侧", "西北侧", "场地边缘"],
  members: ["所有玩家", ...people],
  relations: ["未指定", "标记", "端", "台", "组", "攻击", "目标"],
  labels: ["α", "β", "红色", "蓝色", "黄色", "绿色", "圆形", "三角形", "方形", "叉形", "问号", "箭头"],
  events: ["攻击", "状态", "施放", "发动攻击", "移动", "击飞", "击退", "突进", "传送", "扩散", "爆炸", "转化", "复原", "取点", "吞噬", "生效", "判定", "接触", "命中", "结算", "扇形", "圆形", "直线", "环形", "阵列", "落点预兆", "切场", "释放", "解除", "驱散", "充能", "转场", "触发", "发动"],
  scenes: ["初始场地", "风场", "火场", "水场", "冰场", "雷场"],
  quantities: ["本次累计量", "当前层数", "本轮命中次数", "当前 HP", "最大 HP", "当前基础值", "当前有效值"],
  skills: ["大冲击", "大爆炸", "全体攻击", "范围攻击", "分摊攻击"],
  anchors: ["首领", "场心", "自身", "目标", "该塔", "该对象", "记录位置", "落点", "区域中心", "该板落点"],
  pools: ["全员", "玩家", "存活玩家", "非防护玩家", "防护玩家", "治疗玩家", "进攻玩家", "本台玩家", "本组玩家",
    "范围内的玩家", "每座塔内的玩家", "未被选中的玩家", "本轮未被选中的玩家", "本次命中者", "每次判定的参与者", "场上所有对象"],
  excludes: ["本轮已有标记者", "上一轮目标", "已锁定的玩家", "持有者", "本次命中者", "死亡的玩家", "防护玩家", "治疗玩家", "进攻玩家", "自身"],
  signals: ["自身的状态图标", "自身的状态", "其他玩家", "首领", "连线", "点名标记", "范围预兆", "落点预兆", "场地标记", "该对象", "该塔"],
  qualifiers: ["的每次判定", "的首次判定", "的末次判定", "的每一击", "的首击", "的末击", "每击", "每轮", "的每次命中", "的每次结算", "的咏唱结束", "的每次触发"],
  scope: ["本次判定", "本次", "本轮", "本击", "本组", "本批", "本次命中", "本轮每次", "本轮本击", "本座塔本次", "各自本次", "对应一击", "首轮", "首击", "上一轮", "上一次", "最近一次"],
  read: ["的选取结果", "的名单", "的命中名单", "的参与者名单", "的记录", "记录的位置", "记录的范围", "记录的面向", "记录的身份", "的层数", "的累计值"],
  limits: ["本轮不重复", "本组不重复", "各组独立选取", "逐个来源独立选取", "人数不足时不补选", "人数不足时仅取现有玩家", "并列时随机选取", "并列时全部选取", "并列时按仇恨从高到低选取", "本组不重复，人数不足时不补选"],
  terminations: ["持续至本轮结束", "持续至本次判定结束", "持续至下一次命中", "持续至被驱散", "持续至死亡", "持续至战斗结束"],
  aliases: ["本轮目标", "本次目标", "本组目标", "命中名单", "参与者名单", "本击参与者", "本次塔内玩家", "本轮塔", "本次位置", "记录位置", "记录范围", "本次记录", "本轮对象", "本次结果"],
  states: ["存活", "死亡", "正在咏唱", "未在咏唱", "正在移动", "未在移动", "正在滑行", "未处于滑行中", "可被选取", "不可被选取", "可见", "不可见", "已命中", "未命中"],
};

export function newEntityNames(kind: EntityKind, entities: Entity[] = []) {
  const names = kind === "地点" ? vocab.positions : kind === "对象" ? vocab.objects.filter(name => basis.has(name)) :
    kind === "角色" ? ["玩家", "首领"] : kind === "方向" ? bearings : [];
  return names.filter(name => name !== "未指定" && name !== "场上" && !isCombinedWord(name) &&
    !entities.some(e => e.kind === kind && e.name === name));
}

export type Vocabulary = keyof typeof vocab;
export function vocabularyFor(c: Clause, field: string): Vocabulary | undefined {
  switch (field) {
    case "at": return "times";
    case "qualifier": return "qualifiers";
    case "actor": case "owner": return "actors";
    case "scope": return "scope";
    case "pool": return "pools";
    case "exclude": return "excludes";
    case "limits": return "limits";
    case "origin": case "place": return "places";
    case "direction": return "directions";
    case "region": return "regions";
    case "status": return "statuses";
    case "duration": return "terminations";
    case "value": return c.kind === "read" ? "read" : "values";
    case "signal": return "signals";
    case "alias": return "aliases";
    case "cause": return "states";
  }
}

export function wordBank(index: Index, current: Clause, shared?: Map<Vocabulary, Set<string>>) {
  const custom = new Map<Vocabulary, Set<string>>();
  function add(group: Vocabulary | undefined, value?: string) {
    if (!group || !value?.trim() || value.length > 64 || /[\r\n「」]/.test(value)) return;
    if (!custom.has(group)) custom.set(group, new Set());
    custom.get(group)!.add(value);
  }
  const taken = new Set<string>();
  for (const { c, m } of index.values()) {
    if (m === index.get(current.id)?.m && c !== current) taken.add(c.values.alias);
    add("skills", m.title);
    if (c.time.mode === "指定时点" && !c.parameters?.at) add("times", c.time.at);
    for (const [field, value] of Object.entries(c.values)) {
      if (!c.parameters?.[field]) add(vocabularyFor(c, field), value);
    }
    add("anchors", c.values.actor);
    for (const expr of Object.values(c.parameters ?? {})) {
      for (const { op, args } of allAtoms(expr.items)) {
        for (const [key, spec] of Object.entries(operations[op].fields)) {
          const text = args[key];
          if (spec.type === "term" && typeof text === "string" && activeParameter({ args }, spec)) {
            add(spec.words, text);
            if (spec.words === "actors") add("anchors", text);
          }
        }
      }
    }
  }
  return (group: Vocabulary) => {
    const earlier = [...(custom.get(group) ?? [])].filter(item => !vocab[group].includes(item));
    const available = (value: string) => group !== "aliases" || !taken.has(value);
    const saved = [...(shared?.get(group) ?? [])].filter(s => !vocab[group].includes(s) && !custom.get(group)?.has(s));
    return { common: vocab[group].filter(available), project: earlier.filter(available), saved };
  };
}
export type WordBank = ReturnType<typeof wordBank>;
