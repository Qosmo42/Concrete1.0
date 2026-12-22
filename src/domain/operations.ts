import { countText, participation } from "./headcounts";
import { outputs, type Clause } from "./model";
import { events, qualifiers } from "./patterns/events";
import { subjects, objectPatterns } from "./patterns/subjects";
import { combat } from "./patterns/combat";
import { stateChanges, tests } from "./patterns/state";
import { spatial, playback } from "./patterns/spatial";
import { boundTerm, defaulted, implicit, num, op, optionalChoice, pick, term, type Operation, type Parameter } from "./operationSpec";
export type { NumberKind, Operation, Parameter } from "./operationSpec";

const target = term("承受者", "people", "全员", "名单", "身份", "对象");
const actor = term("对象", "actors", "该玩家", "名单", "身份", "对象");
const source = term("来源", "actors", "首领", "身份", "对象");
const area = term("区域", "regions", "该塔", "范围", "对象");
const status = term("状态", "statuses", "");
const skill = term("技能", "skills", "");
const point = term("基准", "anchors", "首领", "位置", "对象", "身份");
const direction = term("方向", "directions", "自身正前方", "位置");
const compare = pick("关系", ["至少", "恰好", "至多", "超过", "不足"]);
const relation = (s: string) => s === "恰好" ? "恰好为" : s;
const times = num("次数", "次");
const layers = num("层数", "层");
const seconds = num("时长", "秒", "1", "positive");
const distance = num("距离", "米", "5", "positive");
const count = num("人数", "人");
const per = pick("生效范围", ["每层", "持续期间", "每次触发时"]);
const attributes = pick("属性", ["造成的伤害", "受到的伤害", "造成的治疗量", "受到的治疗量", "移动速度", "最大 HP"]);
const trigger = pick("触发点", [
  "咏唱结束时", "咏唱开始时", "准备时", "判定时", "点名时", "施放时", "命中时", "生效时", "结算时",
  "开始时", "结束时", "出现时", "消失时", "到期时", "发动时", "选人时", "读条开始时", "读条结束时", "赋予状态时",
]);
const precision = pick("精度", ["精确", "约"]);
const around = (a: Record<string, string>) => a.precision === "约" ? "约" : "";
const order = pick("顺序", ["最近", "最远"]);
const byDistance = (a: Record<string, string>) => `距${a.point}${a.order}的 ${a.count} 人`;
const fromPoint = { source, point, order, count };
const timingSide = pick("相对方向", ["后", "前"]);
const damage = {
  element: pick("元素", ["未指定", "无属性", "火属性", "冰属性", "雷属性", "风属性", "水属性", "土属性", "光属性", "暗属性"]),
  school: pick("类型", ["魔法", "物理", "物理打击", "物理斩击", "物理突刺", "特殊", "未指定"]),
};
const known = (s: string) => s === "未指定" ? "" : s;
const hit = (a: Record<string, string>) => known(a.element) + known(a.school) + "伤害";
const movement = pick("动作", ["移动", "击退", "击飞", "突进", "滑行"]);
const which = pick("取值", ["当前位置", "当前面向", "身份", "当前 HP", "当前层数", "当前范围", "当时的位置"]);
const rankingProperty = pick("排序依据", ["仇恨", "当前 HP", "剩余 HP 比例", "最大 HP", "层数"]);
const calculation = {
  factor: num("系数", "", "1", "positive"), x: term("数值来源", "quantities", "", "数值"),
  operation: optionalChoice("系数运算", "乘", "除"),
};
const productText = (a: Record<string, string>) =>
  a.operation === "除" ? a.x + " ÷ " + a.factor : a.factor + " ×" + a.x;

const baseRules = {
  zonePlayers: op("取区域中的玩家", { when: pick("时点", ["此时", "未指定"]), area: { ...area, label: "对象或区域" }, side: pick("位置", ["内", "外"]),
    group: term("候选玩家", "members", "所有玩家", "名单", "身份") },
    (a, _, sources) => (sources?.group === "名单" ? a.group + "中" : "") +
      known(a.when) + "位于" + a.area + a.side + "的" + (sources?.group === "名单" ? "玩家" : a.group)),
  unique: op("取唯一符合者", { actor: term("对象", "people", "承接者") }, a => "唯一的" + a.actor),
  aggro: op("按属性取前几人或后几人", { property: defaulted(rankingProperty), order: optionalChoice("取序", "前", "后"), count },
    a => `${a.property}${a.order} ${a.count} 人`),
  hitPlayers: op("按攻击范围与结果选人", { when: optionalChoice("发生范围", "该次", "本次", "本轮", "本击", "每次"),
    radius: num("半径", "米", "4", "positive"), shape: optionalChoice("形状", "圆形", "扇形"),
    result: optionalChoice("条件", "命中", "未命中"), pool: defaulted(term("候选", "people", "玩家", "身份", "名单")) },
    (a, _, source) => (source?.pool === "名单" ? a.pool + "中" : "") +
      `${a.when}半径 ${a.radius} 米${a.shape}攻击${a.result}的${source?.pool === "名单" ? "玩家" : a.pool}`),
  moment: op("按次或按轮", { period: pick("频率", ["每次", "每轮", "每组", "每批", "每击", "首次", "最后一次", "每个对象", "本次", "本轮", "本组", "本批"]), trigger },
    a => a.period + a.trigger),
  rounds: op("指定轮数", { rounds: num("总轮数", "轮"), trigger },
    a => `共 ${a.rounds} 轮。每轮${a.trigger}`),
  ordinal: op("第几次触发", { n: num("序号", ""), unit: pick("单位", ["次", "轮", "组", "批", "击"]), trigger },
    a => `第 ${a.n} ${a.unit}${a.trigger}`),
  roundRange: op("连续几轮", { start: num("起始轮", "轮"), end: num("结束轮", "轮", "3"), trigger },
    a => `第 ${a.start} 至 ${a.end} 轮各轮${a.trigger}`),
  series: op("连续多击", { n: num("总击数", "击", "3"), trigger },
    a => `连续 ${a.n} 击的每击${a.trigger}`),
  skillTime: op("技能事件", { skill, trigger }, a => a.skill + a.trigger),
  repeatedSkill: op("每轮或每次技能", { period: pick("频率", ["每轮", "每次", "每组", "每批", "各次", "各自", "本轮", "本次"]), skill, trigger },
    a => a.period + a.skill + a.trigger),
  actorTime: op("对象事件", { actor, event: pick("事件", ["出现时", "消失时", "开始时", "发动时", "到期时", "自然到期时", "判定时", "结算时", "被激活时", "被拉断时", "复制时", "开始追逐时", "当前 HP 恢复至上限时", "变为不可选中前", "恢复可选中后"]) },
    a => a.actor + a.event),
  during: op("生效期间", { actor, window: pick("期间", ["存续期间", "有效期间", "移动期间", "生效期间", "咏唱期间", "期间"]) }, a => a.actor + a.window),
  statusTime: op("状态事件", { actor, status, event: pick("事件", ["获得", "失去", "被解除", "到期", "被驱散", "主动消耗"]) },
    a => ["获得", "失去", "主动消耗"].includes(a.event) ? `${a.actor}${a.event}「${a.status}」时` : `${a.actor}的「${a.status}」${a.event}时`),
  offset: op("时间偏移", { base: pick("锚点", ["咏唱结束", "咏唱开始", "施放", "命中", "结算", "出现", "战斗开始", "读条开始", "读条结束"]), precision, seconds, side: timingSide },
    a => `${a.base}${around(a)} ${a.seconds} 秒${a.side}`),
  objectOffset: op("对象事件偏移", { actor, event: pick("锚点", ["出现", "消失", "被击破", "被命中", "结算"]), precision, seconds, side: timingSide },
    a => `${a.actor}${a.event}${around(a)} ${a.seconds} 秒${a.side}`),
  occurrence: op("关联事件的第几次", { n: num("序号", ""), unit: pick("类型", ["次判定", "次命中", "次结算", "轮", "击"]) },
    a => `的第 ${a.n} ${a.unit}`),
  occurrenceRange: op("指定轮次与击次", { round: num("轮次", "轮"), hit: num("击次", "击") },
    a => `第 ${a.round} 轮第 ${a.hit} 击`),
  purpose: op("职业与分组", { role: pick("职业类别", ["全体", "防护", "治疗", "进攻", "非防护", "非治疗", "非进攻"]), group: pick("范围", ["全部", "本组", "本台", "本轮", "本座塔内", "范围内", "本次命中"]),
    also: optionalChoice("并入职业", "未指定", "防护", "治疗", "进攻"),
    format: optionalChoice("称呼", "包含玩家", "仅职业") },
    a => (a.group === "全部" ? "" : a.group + "的") + a.role +
      (a.also === "未指定" ? "" : "与" + a.also) + (a.format === "仅职业" ? "" : "玩家")),
  byStatus: op("按持有状态筛选", { inclusion: pick("条件", ["持有", "未持有"]), status,
    pool: term("候选", "pools", "存活玩家", "名单", "身份"), format: optionalChoice("写法", "完整", "状态名加者") },
    a => a.format === "状态名加者" && a.inclusion === "持有"
      ? (a.pool === "玩家" ? "" : a.pool + "中的") + a.status + "者"
      : a.inclusion + "「" + a.status + "」的" + a.pool),
  inArea: op("按区域筛选", { area, side: pick("位置", ["内", "外"]), pool: term("候选", "pools", "存活玩家", "名单", "身份"),
    format: optionalChoice("写法", "区域内外", "直接连用") },
    a => a.area + a.side + (a.format === "直接连用" ? "" : "的") + a.pool),
  quantity: op("指定数量", { n: num("数量", ""), unit: pick("单位", ["人", "个", "名", "座", "种", "组", "对"]) },
    a => `${a.n} ${a.unit}`),
  distanceOrder: op("按距离取前几人", { point, order, count }, byDistance),
  namedList: op("已命名的名单", { list: boundTerm("名单", "any", "名单") }, a => a.list),
  distanceRank: op("按距离取第几人", { point, order: pick("顺序", ["近", "远"]), rank: num("名次", "名") },
    a => `距${a.point}第 ${a.rank} ${a.order}的玩家`),
  ranking: op("按属性排序", { property: rankingProperty, order: pick("顺序", ["最高", "最低", "降序取第"]), count: num("人数或名次", "") },
    a => a.order === "降序取第" ? `${a.property}第 ${a.count} 的玩家` : `${a.property}${a.order}的 ${a.count} 人`),
  grouping: op("分组与缺额", {
    group: pick("重复限制", ["本组不重复", "本轮不重复", "各组独立选取", "逐个来源独立选取", "允许重复", "未指定"]),
    tie: pick("并列", ["未指定", "并列时随机选取", "并列时全部选取", "并列时按仇恨从高到低选取"]),
    shortage: pick("人数不足时", ["不补选", "仅取现有玩家", "重新选取", "跳过本次判定", "未指定"]),
  }, a => [known(a.group), known(a.tie), known(a.shortage) && "人数不足时" + a.shortage].filter(Boolean).join("，")),
  relativePoint: op("相对位置", { point, direction, distance, format: optionalChoice("表述", "距离", "量取") },
    a => a.format === "量取" ? `从${a.point}沿${a.direction}量取 ${a.distance} 米的位置` : `从${a.point}向${a.direction} ${a.distance} 米处`),
  location: op("对象位置", { actor, when: pick("取样时点", ["当前", "当时", "点名时", "锁定时", "咏唱开始时", "咏唱结束时", "判定时", "命中时"]) },
    a => `${a.actor}${a.when}的位置`),
  toward: op("相对于对象的方向", { point, basis: optionalChoice("方向依据", "所在方向", "面向", "正前方", "正后方", "左侧", "右侧") },
    a => a.point + a.basis),
  rotated: op("旋转角度", { direction, turn: pick("旋向", ["顺时针", "逆时针"]), degrees: num("角度", "°", "90", "positive") },
    a => `${a.direction}${a.turn}旋转 ${a.degrees}° 的方向`),
  snapshot: op("指定时点取值", { when: pick("取样时点", ["咏唱开始时", "咏唱结束时", "点名时", "判定时", "命中时", "结算时"]), which },
    a => a.when + "的" + a.which),
  statusValue: op("取状态属性", { status, property: pick("读取属性", ["层数", "剩余时间", "来源", "持有者", "累计值"]) },
    a => `「${a.status}」的${a.property}`),
  readNamed: op("读取已命名结果", { prefix: pick("取值方式", ["的", "记录的", "锁定的"]), result: boundTerm("结果", "source", ...outputs) },
    a => a.prefix + a.result),
  readPart: op("读取判定结果", { property: pick("读取属性", ["目标", "名单", "选取结果", "承接者", "类型", "命中名单", "参与者名单", "记录", "层数", "累计值"]) },
    a => "的" + a.property),
  readProperty: op("读取对象属性", { property: pick("读取属性", ["位置", "面向", "身份", "完整范围", "命中名单", "参与者名单", "当前 HP", "当前层数", "累计值"]) },
    a => "记录的" + a.property),
};

const angle = num("开角", "°", "90", "angle");
const actions = {
  sourceDamage: op("指定来源逐人造成伤害", { source, target, times, ...damage },
    a => `${a.source}对${a.target}各造成 ${a.times} 次${hit(a)}`),
  eachDamage: op("逐人受伤，次数未指定", { target, ...damage }, a => `对${a.target}各造成${hit(a)}`),
  circleAt: op("按距离选人发动圆形攻击", { ...fromPoint, power: pick("强度", ["未指定", "高伤害", "致命"]) },
    a => `${a.source}以${byDistance(a)}为中心发动${known(a.power)}圆形攻击`),
  coneAt: op("按距离选人发动扇形攻击", {
    ...fromPoint, method: pick("发动方式", ["发动", "各发动"]), precision, angle,
    share: pick("分配", ["未指定", "由扇形内玩家分摊", "由扇形内玩家均分"]),
  }, a => `${a.source}朝${byDistance(a)}${a.method}${around(a)} ${a.angle}° 的扇形攻击` + (known(a.share) && "，" + a.share)),
  namedAttack: op("发动指定形状的技能", {
    share: pick("分配", ["未指定", "可分摊", "可均分"]), shape: pick("形状", ["圆形", "扇形", "环形", "直线"]), skill,
  }, a => `发动${known(a.share) && a.share + "的"}${a.shape}攻击「${a.skill}」`),
  beginCast: op("开始咏唱", { source, skill }, a => a.source + "开始咏唱" + a.skill),
  direct: op("对目标造成伤害", { target: implicit(term("承受者", "people", "范围内玩家", "名单", "身份", "对象"), "前项对象"),
    scale: optionalChoice("强度", "未指定", "高额", "致命", "少量"), ...damage },
    a => (a.target ? "对" + a.target : "") + "造成" + known(a.scale) + hit(a)),
  fullscreen: op("发动全屏技能", { skill, method: pick("表述", ["发动全屏", "发动全屏攻击"]) },
    a => `${a.method}「${a.skill}」`),
  cancelCast: op("不发动技能", { actor, skill }, a => `${a.actor}不发动「${a.skill}」`),
  inflict: op("附加定时状态", { target, status, seconds }, a => `对${a.target}附加持续 ${a.seconds} 秒的「${a.status}」`),
  product: op("按记录数值计算伤害", calculation, a => "伤害量为 " + productText(a)),
  difference: op("带上限或下限的伤害计算", { actor, skill, floor: num("界限值", "", "0", "natural"),
    bound: optionalChoice("取值规则", "取较大值", "取较小值"), base: num("基准", "", "1", "natural"),
    combine: optionalChoice("基准运算", "减", "加"), ...calculation },
    a => `${a.actor}的${a.skill}伤害量取 ${a.floor} 和 ${a.base} ${a.combine === "减" ? "−" : "+"} ${productText(a)}中的${a.bound.slice(1)}`),
  damage: op("分别造成伤害", { target, times, ...damage },
    a => `对${a.target}各造成 ${a.times} 次${hit(a)}`),
  share: op("分摊或均分伤害", {
    members: term("参与者", "people", "范围内的玩家", "名单"), distribution: pick("分配", ["分摊", "均分"]), ...damage,
  }, a => `由${a.members}${a.distribution}本次${hit(a)}`),
  gather: op("选取区域内外的玩家", { when: optionalChoice("取样", "此时", "届时", "判定时", "命中时"), area, side: pick("位置", ["内", "外"]), members: term("成员", "people", "全体玩家", "名单") },
    a => `选出${a.when}在${a.area}${a.side}的${a.members}`),
  cast: op("发动技能", { source, target, times, skill },
    a => `${a.source}对${a.target}发动 ${a.times} 次「${a.skill}」`),
  castDamage: op("发动技能并造成伤害", { source, target, times, skill, scale: pick("强度", ["未指定", "高额", "致命", "少量"]), ...damage },
    a => `${a.source}对${a.target}发动 ${a.times} 次「${a.skill}」，造成${known(a.scale)}${hit(a)}`),
  addStatus: op("附加状态", { source, target, status, seconds },
    a => `${a.source}对${a.target}附加「${a.status}」，持续 ${a.seconds} 秒`),
  stacks: op("改变状态层数", { actor, status, method: pick("改变方式", ["获得", "失去", "设为"]), layers },
    a => a.method === "设为" ? `将${a.actor}的「${a.status}」设为 ${a.layers} 层` : `${a.actor}${a.method} ${a.layers} 层「${a.status}」`),
  clearStatus: op("解除或消耗状态", { actor, method: pick("方式", ["解除", "消耗", "驱散"]), status },
    a => `${a.method}${a.actor}的「${a.status}」`),
  setHP: op("直接设定 HP", { target, hp: num("当前 HP", "", "1", "natural") }, a => `将${a.target}的当前 HP 设为 ${a.hp}`),
  death: op("令对象死亡", { target }, a => `令${a.target}死亡`),
  push: op("强制位移", { actor, movement, direction, distance },
    a => `令${a.actor}从当前位置向${a.direction}${a.movement} ${a.distance} 米`),
  warp: op("移至指定对象或位置", { actor: implicit(actor, "前项对象"),
    movement: optionalChoice("方式", "传送至", "传送到", "关入", "移入", "拉入"),
    destination: term("终点", "destinations", "场心", "位置", "对象") },
    a => (a.actor ? "将" + a.actor : "") + a.movement + a.destination),
  warpFrom: op("按基准、方向和距离传送", { area, consume: pick("处理区域", ["移除", "保留"]), actor,
    point: term("基准", "anchors", "区域中心", "位置", "对象"), direction, distance },
    a => `${a.consume}${a.area}，将${a.actor}传送到从${a.point}沿${a.direction}量取 ${a.distance} 米的位置`),
  removeAll: op("移除一类对象", { object: term("对象类型", "objects", "塔") }, a => "移除所有在场的" + a.object),
  appearance: op("改变场地外观", { look: term("场地外观", "scenes", "初始场地"), method: optionalChoice("方式", "改变", "恢复") },
    a => (a.method === "恢复" ? "恢复" : "将场地外观改为") + a.look),
  remove: op("移除、保留或改变对象状态", { object: term("对象", "targets", "该对象", "对象", "范围"),
    method: optionalChoice("方式", "移除", "保留", "激活", "停止", "解除", "发动", "生成", "恢复") }, a => a.method + a.object),
  eachRecord: op("分别记录取值", { actor, which }, a => `记录${a.actor}各自的${a.which}`),
  seriesRecord: op("连续记录对象属性", { times: num("次数", "次", "3"), actor,
    property: optionalChoice("读取属性", "位置", "面向", "身份", "范围", "当前 HP", "层数"), precision, seconds },
    a => `连续 ${a.times} 次记录${a.actor}各自当时的${a.property}，相邻两次${around(a)}隔 ${a.seconds} 秒`),
  remember: op("记录对象属性", { actor, which }, a => `记录${a.actor}的${a.which}`),
  modify: op("按比例增减属性", { per, attributes, change: pick("改变", ["提高", "降低"]), rate: num("比例", "%", "10", "positive") },
    a => `${a.per}使${a.attributes}${a.change} ${a.rate}%`),
  scale: op("按倍率修正属性", { per, attributes, factor: num("倍率", "倍", "1.1", "positive") },
    a => `${a.per}使${a.attributes}乘以 ${a.factor}`),
  permission: op("限制行动许可", { permission: pick("许可", ["禁止", "允许"]), subject: pick("行动", ["普通步行", "转向", "受理移动指令", "使用技能", "主动移动", "咏唱", "复活"]) },
    a => a.permission + a.subject),
  immune: op("免疫指定结果", { effect: pick("免疫对象", ["击退", "击飞", "强制位移", "物理伤害", "魔法伤害", "本次伤害", "死亡"]) },
    a => "免疫" + a.effect),
};

const conditions = {
  occupied: op("区域内外参与人数", { area, ...participation }, a => a.area + a.side + countText(a, "who")),
  hasStatus: op("状态持有", { actor, kind: pick("判断", ["持有", "未持有"]), status },
    a => `${a.actor}${a.kind}「${a.status}」`),
  stackTest: op("状态层数", { actor, status, compare, n: num("层数", "层", "1", "natural") },
    a => `${a.actor}持有的「${a.status}」${relation(a.compare)} ${a.n} 层`),
  lifeTest: op("生命值比例", { actor, compare, hp: num("剩余比例", "%", "50", "percent") },
    a => `${a.actor}的当前 HP ${relation(a.compare)}最大 HP 的 ${a.hp}%`),
  positionTest: op("空间关系", { actor, relation: pick("关系", ["位于", "未位于", "进入", "离开", "接触", "未接触"]), area },
    a => `${a.actor}${a.relation}${a.area}`),
  distanceTest: op("对象距离", { actor, point, compare, distance },
    a => `${a.actor}与${a.point}的距离${relation(a.compare)} ${a.distance} 米`),
  member: op("名单归属", { actor, test: pick("判断", ["属于", "不属于"]), list: term("名单", "people", "本次命中者", "名单") },
    a => `${a.actor}${a.test}${a.list}`),
  actorTest: op("对象当前情况", { actor, state: term("情况", "states", "存活") },
    a => a.actor + a.state),
  counter: op("累计次数", { actor, event: pick("事件", ["有效接触", "被命中", "成功判定", "发动", "参与分摊", "受到伤害"]), compare, n: num("次数", "次", "1", "natural") },
    a => `${a.actor}的${a.event}次数${relation(a.compare)} ${a.n} 次`),
};

const objects = {
  n: num("数量", ""), unit: pick("单位", ["座", "个", "只", "名", "颗", "条", "组", "对", "把", "枚", "道", "片"]),
  object: term("对象类型", "objects", "塔"),
};
const radius = num("半径", "米", "4", "positive");
const other = {
  spawn: op("指定数量与类型", objects, a => `${a.n} ${a.unit}${a.object}`),
  circle: op("带半径的对象", { ...objects, radius },
    a => `${a.n} ${a.unit}半径 ${a.radius} 米的${a.object}`),
  sameArea: op("沿用范围生成对象", { ...objects, area: term("区域", "regions", "范围", "范围", "对象") },
    a => `${a.n} ${a.unit}与${a.area}相同的${a.object}`),
  pairAngle: op("两个对象相对基准夹角", { pair: term("两个对象", "collections", "两塔", "对象"), point, angle: num("夹角", "°", "90", "angle") },
    a => `${a.pair}相对${a.point}夹角为 ${a.angle}°`),
  lifetime: op("存在时长", { seconds }, a => `各自存在 ${a.seconds} 秒后移除`),
  termination: op("移除时机", { event: pick("终止条件", ["首次接触玩家", "被命中", "完成判定", "本轮结束", "被击破", "对应状态解除"]) },
    a => `各自在${a.event}时移除`),
  initial: op("初始计数", { property: pick("记录属性", ["接触次数", "命中次数", "剩余次数", "累计伤害", "层数"]), n: num("初值", "", "0", "natural") },
    a => `各自记录${a.property}，初值为 ${a.n}`),
  layers: op("指定层数", { layers }, a => `${a.layers} 层`),
  duration: op("持续秒数", { seconds }, a => `持续 ${a.seconds} 秒`),
  lasting: op("持续至指定事件", { skill, trigger }, a => `持续至${a.skill}${a.trigger}`),
  viewing: op("观察距离", { distance, side: pick("可见区域", ["内", "外"]) }, a => `仅限 ${a.distance} 米${a.side}`),
  exception: op("可见性例外", { actor }, a => a.actor + "除外"),
  ownSignal: op("自身信号", { signal: pick("类别", ["状态", "状态图标", "外观", "连线", "位置"]) }, a => "自身" + a.signal),
  marker: op("对象的信号", { actor, signal: pick("信号类别", ["状态图标", "点名标记", "连线", "范围预兆", "外观", "面向", "状态", "落点预兆"]) },
    a => `${a.actor}的${a.signal}`),
  replaceTimes: op("覆盖次数", { times }, a => `将次数改为 ${a.times} 次`),
  replaceTime: op("覆盖间隔", { seconds }, a => `将间隔改为 ${a.seconds} 秒`),
  replaceRadius: op("覆盖半径", { radius }, a => `将半径改为 ${a.radius} 米`),
  replaceTarget: op("覆盖目标", { actor }, a => `将目标改为${a.actor}`),
};

const allActions = { ...actions, ...combat, ...stateChanges, ...spatial, ...playback };
const allConditions = { ...conditions, ...tests };
const registry = { ...baseRules, ...allActions, ...allConditions, ...other, ...events, ...qualifiers, ...subjects, ...objectPatterns };
export const operations: Record<string, Operation> = registry;
type Op = keyof typeof registry;

// 组合只复用已有的操作。动作、条件以及必须绑定命名结果的参数不能当作名词填入。
const memberInputs: Op[] = ["inArea", "membership", "ranking", "distanceOrder", "distanceRank", "byStatus", "purpose", "subject", "namedList", "relativeOwner"];
const locationInputs: Op[] = ["objectLocation", "actorLocation", "relativePoint", "relativeLocation", "eventLocation"];
export function inputsFor(spec: Parameter): string[] {
  if (spec.type !== "term" || spec.binding || spec.baseOnly) return [];
  switch (spec.words) {
    case "objects": return ["selectedObject"];
    case "collections": return ["selectedObject", "counted"];
    case "targets": return ["selectedObject", "objectLocation", "subject"];
    case "regions": return ["selectedObject", "objectLocation"];
    case "actors": return ["selectedObject", ...memberInputs];
    case "members": case "people": case "excludes": return memberInputs;
    case "pools": return [...memberInputs, "selectedObject"];
    case "destinations": return [...locationInputs, "selectedObject", ...memberInputs];
    case "places": case "positions": return locationInputs;
    case "directions": return ["toward"];
    case "quantities": return ["sumValue"];
    case "values": return ["snapshot", "statusValue", "sumValue"];
    case "anchors": return [...locationInputs, "selectedObject", "relativeOwner", "byStatus"];
    default: return [];
  }
}
export const patternCategories = {
  事件限定: Object.keys(qualifiers), 进阶时点: Object.keys(events), 选取与定位: Object.keys(subjects),
  对象: Object.keys(objectPatterns), 攻击与分配: Object.keys(combat), 状态与配对: Object.keys(stateChanges),
  位置与场地: Object.keys(spatial), 记录与重现: Object.keys(playback), 判定: Object.keys(tests),
};
const allowed: Record<string, Op[]> = {
  at: ["moment", "rounds", "ordinal", "roundRange", "series", "skillTime", "repeatedSkill", "actorTime", "statusTime", "during", "offset", "objectOffset"],
  qualifier: ["occurrence", "occurrenceRange", "linkedStatus", "eventPart"],
  scope: ["occurrenceRange", "singleScope", "objectScope", "actorScope", "eventScope", "afterScope"],
  pool: ["purpose", "subject", "membership", "byStatus", "inArea", "distanceOrder", "ranking", "namedList", "pairOfKinds", "pairOfAttacks", "friends", "counted", "selectedObject"],
  exclude: ["purpose", "subject", "membership", "byStatus", "inArea", "distanceOrder", "ranking", "namedList", "friends"],
  target: ["distanceOrder", "quantity", "distanceRank", "ranking", "aggro", "zonePlayers", "hitPlayers", "unique", "facing", "counted", "nearestOwn"],
  limits: ["grouping"],
  origin: ["location", "relativePoint", "objectLocation", "eventLocation", "relativeLocation", "actorLocation", "selectedObject", "vertices"],
  place: ["location", "relativePoint", "objectLocation", "eventLocation", "relativeLocation", "actorLocation", "vertices"],
  direction: ["toward", "rotated"],
  object: ["circle", "spawn", "sameArea", "objectState", "persistence", "threeKinds"],
  life: ["lifetime", "termination", "initial", "pairAngle", "independently", "coordinate", "twinAngle", "distribute"],
  amount: ["layers"],
  duration: ["duration", "lasting"],
  signal: ["marker", "ownSignal", "subject", "selectedObject"],
  limit: ["viewing", "exception"],
  overrides: ["replaceTimes", "replaceTime", "replaceRadius", "replaceTarget"],
  actor: ["purpose", "membership", "byStatus", "inArea", "ranking", "subject", "selectedObject"],
  region: ["subjectResult", "selectedObject", "objectLocation"],
  owner: ["purpose", "membership", "byStatus", "inArea", "ranking", "subject", "selectedObject", "actorLocation", "attached", "relativeOwner"],
};
export function fieldType(field: string) {
  if (["action", "yes", "no", "behavior"].includes(field)) return "动作";
  if (["cause", "condition"].includes(field)) return "条件";
  return "参数";
}

export function optionsFor(c: Clause, field: string): string[] {
  const type = fieldType(field);
  if (type === "动作") {
    const primary = c.kind === "repeat" ? ["gather", "damage", "share", "cast"] :
      c.kind === "status" ? ["modify", "scale", "permission", "immune"] : ["damage", "share", "cast", "castDamage"];
    return [...primary, ...Object.keys(allActions).filter(op => !primary.includes(op))];
  }
  if (type === "条件") return Object.keys(allConditions);
  if (field === "at") return [...allowed.at, ...Object.keys(events)];
  if (field === "value") return c.kind === "record" ? ["snapshot", "statusValue", "configuration", "twoSnapshots", "feature", "orderedValue", "deltaValue", "sumValue"] :
    ["readProperty", "readPart", "readNamed", "lockedCount"];
  return Object.hasOwn(allowed, field) ? allowed[field] : [];
}
