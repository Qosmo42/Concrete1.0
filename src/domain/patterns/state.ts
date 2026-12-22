import { countText, participation } from "../headcounts";
import { coefficient, modifier, periodicChoices, periodicText } from "../modifiers";
import { choice, chinese, defaulted, implicit, num, op, optional, optionalChoice, term } from "../operationSpec";

const actor = term("主体", "actors", "该玩家", "名单", "身份", "对象");
const status = term("状态", "statuses", "标记");
const object = term("对象", "objects", "塔", "对象");
const skill = term("技能", "skills", "范围攻击");
const action = choice("变化", "解除", "消耗", "驱散", "移除");
const relation = choice("方向", "降低", "提高", "翻倍", "减半", "乘");
const location = term("收容物", "actors", "牢笼", "对象");
const duration = num("时长", "秒", "3", "positive");
const count = num("人数", "人", "2");
const list = term("名单", "people", "参与者", "名单");
const control = choice("控制方式", "关入", "移入", "传送至", "拉入");
const sample = choice("选取方式", "随机选出", "选出", "锁定", "随机锁定");
const mark = (name: string, initial = "α") => term(name, "labels", initial);
const scope = choice("范围", "该", "每个", "本", "各", "未指定");

export const stateChanges = {
  detonate: op("对象触发变化", { scope, object, change: choice("变化", "爆炸", "消失", "激活", "停止移动", "开始移动", "被破坏") },
    a => optional(a.scope) + a.object + a.change),
  changeStatus: op("改变状态", { method: choice("方式", "附加", "移除", "解除", "刷新"), status }, a => a.method + a.status),
  dualStatus: op("附加一对状态", { method: choice("方式", "附加", "移除", "解除", "刷新"),
    first: term("状态一", "statuses", "易伤"), second: term("状态二", "statuses", "持续伤害") },
    a => a.method + a.first + "与" + a.second),
  release: op("解除主体持有的效果", { action, actor, status }, a => a.action + a.actor + "的" + a.status),
  derivedEvent: op("由本次变化触发事件", { event: choice("前因", "解除", "驱散", "消耗", "命中", "接触", "爆炸", "死亡", "移除"),
    n: num("次数", "次"), effect: term("触发事件", "events", "爆炸") },
    a => "由该次" + a.event + "触发" + chinese(a.n) + "次" + a.effect),
  releaseInstance: op("移除特定状态实例", { action, which: choice("发生范围", "本次", "该次", "本轮", "所有", "上次"),
    status, format: choice("表述", "状态名", "状态类别") },
    a => a.action + a.which + (a.format === "状态名" ? "「" + a.status + "」" : a.status + "状态")),
  applyLayers: op("对命中者附加层数", { target: term("承受者", "people", "命中者", "名单", "身份"),
    n: num("层数", "层"), status }, a => "对" + a.target + "附加 " + a.n + " 层" + a.status),
  convert: op("对象转化", { scope, object, next: term("转化为", "objects", "牢笼") },
    a => optional(a.scope) + a.object + "转为" + a.next),
  convertKeeping: op("保留特征并限时转化", { keep: choice("保留", "同字母", "同颜色", "同属性", "相反属性", "同方向", "同类别"),
    next: term("转化为", "actors", "该状态"), duration },
    a => "将其转为" + a.keep + "的" + a.next + "，持续 " + a.duration + " 秒"),
  linkPair: op("按标记成对连接", { first: mark("标记一"), second: mark("标记二", "β"), line: term("连线", "objects", "连线") },
    a => "每对 " + a.first + " 与 " + a.second + " 以" + a.line + "连接"),
  pairRoles: op("两组配对", { left: num("第一组人数", "人", "4"), groupA: term("第一组", "people", "防护与治疗", "名单"),
    right: num("第二组人数", "人", "4"), groupB: term("第二组", "people", "进攻玩家", "名单"),
    mode: choice("配对方式", "一一配对", "按距离配对", "随机配对") },
    a => "将 " + a.left + " 名" + a.groupA + "和 " + a.right + " 名" + a.groupB + a.mode),
  pairLabels: op("组内标记分配", { unit: choice("单位", "对", "组", "批"), left: num("第一类人数", "人"), first: mark("标记一"),
    right: num("第二类人数", "人"), second: mark("标记二", "β") },
    a => "每" + a.unit + "各有 " + a.left + " 名 " + a.first + " 与 " + a.right + " 名 " + a.second),
  access: op("限定交互权限和终点", { method: choice("许可", "仅允许", "禁止", "允许"), actor, object,
    interaction: choice("交互", "造成伤害", "产生仇恨", "施加治疗", "使用技能"),
    until: choice("终止事件", "被破坏", "消失", "被激活", "开始移动", "到期") },
    a => a.method + a.actor + "对该" + a.object + a.interaction + "，直至" + a.object + a.until),
  restrictRegion: op("限制进入或离开", { actor, relation: choice("限制", "不能离开", "不能进入", "只能在内部接触", "不能接触"), scope, object },
    a => a.actor + a.relation + optional(a.scope) + a.object),
  ticks: op("按间隔重复效果", { duration,
    change: { ...choice("周期结果", ...Object.keys(periodicChoices)), labels: periodicChoices },
    count: defaulted(num("每次的次数或层数", "")) },
    a => "每隔 " + a.duration + " 秒" + periodicText(a.change, a.count)),
  disable: op("生效期间的行动限制", { action: choice("限制", "移动", "咏唱", "转向", "使用技能", "发动攻击", "获得治疗") },
    a => "期间无法" + a.action),
  ongoing: op("持续伤害或恢复", { result: choice("效果", "受到伤害", "恢复体力", "失去体力", "受到治疗") },
    a => "持续" + a.result),
  changeAttribute: op("改变属性或指定倍率", { duration: choice("范围", "生效期间", "持续期间", "每层", "每次命中后"),
    property: choice("属性", "受到的体力恢复效果", "受到的伤害", "造成的伤害", "造成的治疗量", "移动速度", "攻击速度", "最大 HP"), relation, factor: coefficient("relation") },
    a => a.duration + a.property + modifier(a.relation, a.factor)),
  catchRandom: op("从场上抓取", { mode: choice("方式", "随机抓取", "抓取", "随机选出"), count, control, location },
    a => a.mode + " " + a.count + " 人" + a.control + a.location),
  catchList: op("收容指定名单", { list, count, control, location },
    a => "将" + a.list + chinese(a.count, true) + "人" + a.control + a.location),
  sampleList: op("按名单或现场选人", { list: implicit(list, "不限名单"),
    sample: choice("选取方式", "随机选出", "选出", "锁定", "随机锁定", "随机抓取", "抓取"), count },
    a => (a.list ? "从" + a.list + "中" : "") + a.sample + " " + a.count + " 人"),
  catchSome: op("从名单抽取并收容", { list, sample, count, control, location },
    a => "从" + a.list + "中" + a.sample + " " + a.count + " 人" + a.control + a.location),
  changeTier: op("选中成员改变档数或层数", { count, change: choice("变化", "降低", "提高", "重置"), status,
    property: choice("属性", "档数", "层数", "剩余时间"), effect: choice("后续效果", "激活对应攻击", "停止对应攻击", "解除对应状态", "未指定") },
    a => "仅使这" + chinese(a.count) + "人" + a.change + a.status + a.property + (optional(a.effect) ? "并" + a.effect : "")),
  transform: op("改变或恢复属性", { actor, method: optionalChoice("方式", "改变", "恢复"),
    property: choice("变化项", "形态", "属性", "朝向", "攻击模式", "体型", "目标圈", "仇恨"),
    extra: optionalChoice("附加规则", "未指定", "身位要求", "可选中性", "碰撞体积") },
    a => (a.method === "恢复" ? "恢复" + a.actor + "的" : a.actor + "改变自身") +
      a.property + (optional(a.extra) ? "与" + a.extra : "")),
  overlap: op("两段计时的先后关系", { clock: choice("当前事件", "读条", "咏唱", "移动", "判定", "持续时间"),
    skill, mode: choice("时序", "并行", "依次进行", "同步结束", "同步开始") },
    a => "其" + a.clock + "与" + a.skill + "的计时" + a.mode),
};

export const tests = {
  afterAction: op("前后次序", { event: term("参照事件", "events", "移动"), side: choice("相对时点", "后", "前", "期间"),
    thisEvent: term("当前事件", "events", "施放") }, a => "这是" + a.event + a.side + "的" + a.thisEvent),
  labeledEnd: op("连线端点标记", { end: choice("端点", "该端", "另一端", "起点", "终点"),
    compare: choice("比较", "为", "不为"), label: mark("标记") }, a => a.end + a.compare + " " + a.label),
  firstTrigger: op("每个对象的首次或末次触发", { scope, object, when: choice("判据", "首次", "末次", "再次"), skill },
    a => "这是" + optional(a.scope) + a.object + a.when + "触发" + a.skill),
  marked: op("对象携带标记", { scope: choice("范围", "本次", "本轮", "该", "每个", "未指定"), object,
    test: choice("判断", "带有", "未带有"), label: mark("标记") }, a => optional(a.scope) + a.object + a.test + a.label),
  areaParticipants: op("指定对象周围的参与者", { scope, object, shape: choice("形状", "圆形", "环形", "扇形", "直线"),
    ...participation }, a => optional(a.scope) + a.object + "处的" + a.shape + "范围" + a.side + countText(a, "who")),
};
