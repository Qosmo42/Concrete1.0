import { choice, chinese, num, op, optional, term } from "../operationSpec";

const n = num("序号", "");
const group = choice("分组", "每轮", "本轮", "每组", "本组", "每批", "本批", "各次", "每次", "本次", "未指定");
const unit = choice("单位", "轮", "组", "批", "次", "击");
const trigger = choice("时点", "开始时", "准备时", "出现时", "施放时", "读条开始时", "读条结束时", "发动时", "点名时", "选人时", "判定时", "激活时", "结算时", "命中时", "到期时", "结束后", "结算后");
const each = choice("对象范围", "各", "该", "每个", "每座", "每把", "每条", "每块", "每", "任一", "末个", "本", "未指定");
const skill = term("技能", "skills", "范围攻击");
const object = term("对象", "objects", "塔", "对象");
const actor = term("主体", "actors", "持有者", "身份", "对象", "名单");
const status = term("状态", "statuses", "标记");
const moment = term("事件", "events", "攻击");
const attribute = choice("属性", "火", "水", "风", "土", "雷", "冰", "光", "暗", "相同", "相反");
const side = choice("相对时点", "后", "前");
const stage = choice("频次", "首次", "末次", "每次", "未指定");

export const events = {
  plainTime: op("通用事件时点", { trigger }, a => a.trigger),
  cycleSkill: op("按组或批发生技能", { group, skill }, a => optional(a.group) + a.skill + "时"),
  nthMoment: op("组内指定次序的动作", { group, n, unit, moment },
    a => optional(a.group) + "第" + chinese(a.n, true) + a.unit + a.moment + "时"),
  eventTime: op("行为发生或持续", { group, moment, when: choice("时点", "判定时", "开始时", "结束时", "期间", "完成后", "取点时", "出现时", "发动时", "消失时", "施加时") },
    a => optional(a.group) + a.moment + a.when),
  groupRun: op("固定组数逐组触发", { count: num("总数", "", "2"), unit, mode: choice("处理", "的每", "各自", "中每"), trigger },
    a => chinese(a.count) + a.unit + a.mode + (a.mode === "各自" ? "" : a.unit) + a.trigger),
  hitWindow: op("每组的各击", { group, hits: num("击数", "击", "2"), trigger },
    a => (optional(a.group) ? a.group + "的" : "") + chinese(a.hits) + "击各自" + a.trigger),
  numberedEvent: op("组内第几次事件", { group, n, unit, moment, trigger },
    a => optional(a.group) + "第" + chinese(a.n, true) + a.unit + optional(a.moment) + a.trigger),
  afterEvent: op("前置事件后的首次或每次", { group, actor,
    event: choice("前置事件", "出现", "消失", "到期", "施放", "命中", "结算", "被破坏"), side, stage, moment, trigger },
    a => optional(a.group) + a.actor + a.event + a.side + "的" + optional(a.stage) + a.moment + a.trigger),
  objectEvent: op("按对象逐个触发", { each, object, event: choice("事件", "判定时", "自然到期时", "到期时", "复制时", "被击破时", "出现时", "消失时", "结算时", "被激活时", "命中时") },
    a => optional(a.each) + a.object + a.event),
  objectSkill: op("各对象的技能事件", { each, object, link: choice("关系", "发动", "的", "使用", "触发", "被"), skill, trigger },
    a => optional(a.each) + a.object + a.link + a.skill + (a.link !== "的" && a.trigger === "发动时" ? "时" : a.trigger)),
  stateEvent: op("按对象当前状态触发", { each, feature: choice("特征", "亮起", "未亮起", "激活", "未激活", "被标记", "存活", "失效", "移动中", "静止"), object, trigger },
    a => optional(a.each) + a.feature + "的" + a.object + a.trigger),
  markedEvent: op("带属性标记的对象", { each, attribute, object, trigger },
    a => optional(a.each) + "带" + a.attribute + "标记的" + a.object + a.trigger),
  objectDelay: op("末个事件后逐对象判定", { sequence: choice("对象次序", "末", "首", "每"), unit: choice("单位", "把", "个", "座", "次", "条"),
    object, event: choice("事件", "结算", "出现", "消失", "发动", "被击破"), precision: choice("精度", "约", "精确"), seconds: num("偏移", "秒", "6", "positive"),
    side, scope: choice("适用范围", "在场", "激活的", "未激活的", "被选中的", "未指定"), target: term("判定对象", "objects", "漩涡", "对象") },
    a => a.sequence + a.unit + a.object + a.event + (a.precision === "约" ? "约" : "") + " " + a.seconds + " 秒" + a.side + "，对每个" + optional(a.scope) + a.target),
  exceptSkill: op("排除指定技能的属性攻击", { skill, attribute, trigger },
    a => "除" + a.skill + "以外的" + a.attribute + "属性攻击" + a.trigger),
  hitElement: op("受到指定或相对属性攻击", { actor, method: choice("判据", "被命中", "受到攻击"), attribute },
    a => a.actor + (a.method === "被命中" ? "被" + a.attribute + "属性攻击命中时" : "受到" + a.attribute + "属性的攻击时")),
  hitObject: op("每当对象被技能命中", { unit: choice("单位", "颗", "个", "座", "把", "条", "名"), object, skill,
    event: choice("事件", "命中", "击破", "选中", "移除", "激活") },
    a => "每当一" + a.unit + a.object + "被" + a.skill + a.event + "时"),
  faceEvent: op("按朝向区分落地事件", { face: choice("朝向", "向上", "横向", "向下", "向外", "向内", "向左", "向右"), object,
    event: choice("动作", "落地", "起跳", "停止", "开始移动", "未指定"), trigger },
    a => a.face + (a.face === "横向" ? "" : "的") + a.object + optional(a.event) + a.trigger),
  caught: op("目标被控制时", { actor, action: choice("方式", "关入", "移入", "拉入", "传送至"), place: term("收容物", "actors", "牢笼") },
    a => a.actor + "被" + a.action + a.place + "时"),
  arrival: op("位移到指定对象时", { travel: choice("动作", "突进", "移动", "传送", "跳跃", "击退"), object,
    point: choice("位置", "中心", "边缘", "所在位置", "面前", "身后") },
    a => a.travel + "到" + a.object + a.point + "时"),
  afterSkill: op("动作前后的技能事件", { moment, side, skill, trigger },
    a => a.moment + a.side + "的" + a.skill + a.trigger),
  nthSkill: op("第几轮或第几次技能", { n, unit, skill, trigger },
    a => "第" + chinese(a.n, true) + a.unit + a.skill + a.trigger),
  premature: op("对象提前消失或解除", { each, object, limit: choice("期限", "到期", "结算", "激活", "命中", "判定"), side, action: choice("变化", "消失", "被解除", "被驱散", "被击破", "转移") },
    a => optional(a.each) + a.object + "在" + a.limit + a.side + a.action + "时"),
  tetherEvent: op("连线事件与端点判定", { each, object, event: choice("事件", "被拉断", "连接", "转移", "消失", "相交"), scope: choice("取值", "两端分别", "起点单独", "终点单独", "两端共同") },
    a => optional(a.each) + a.object + a.event + "时，对其" + a.scope + "判定"),
  switchScene: op("事件与场地切换", { object, event: choice("事件", "判定前", "判定后", "出现前", "出现后", "消失后", "结算前"),
    from: term("起始场地", "scenes", "初始场地"), to: term("目标场地", "scenes", "风场") },
    a => a.object + a.event + "从" + a.from + "切换到" + a.to + "时"),
  returnScene: op("事件完成且切场", { actor, event: choice("完成条件", "技能判定完毕", "技能发动", "技能命中", "咏唱结束", "移动结束"),
    transition: choice("切换", "切回", "切换到"), to: term("目标场地", "scenes", "初始场地") },
    a => a.actor + "的" + a.event + "并" + a.transition + a.to + "时"),
  sceneEvent: op("第几次场地中的技能", { n, scene: term("场地", "scenes", "风场"), skill, trigger },
    a => "第" + chinese(a.n, true) + "次" + a.scene + "中，" + a.skill + a.trigger),
  replayAt: op("重现或复制指定技能时", { verb: choice("动作", "重现", "复制", "记录", "释放", "模仿"), skill },
    a => a.verb + a.skill + "时"),
  objectInteraction: op("按对象和发生次数触发", { each, object, stage, action: choice("交互", "吞噬", "接触", "命中", "吸收", "爆炸", "移动") },
    a => optional(a.each) + a.object + optional(a.stage) + a.action + "时"),
  contactCount: op("限定接触对象数量", { relation: choice("关系", "恰有", "至少有", "至多有"), count: num("数量", "个", "2"), object,
    action: choice("空间关系", "相接", "重叠", "相交", "相邻", "分离") },
    a => a.relation + chinese(a.count) + "个" + a.object + a.action + "的现场"),
  instanceEvent: op("逐状态实例触发", { each, status, trigger }, a => optional(a.each) + a.status + "实例" + a.trigger),
};

export const qualifiers = {
  linkedStatus: op("沿用关联条款的状态变化", { group }, (a, anchor) =>
    optional(a.group) + (anchor?.kind === "status" && anchor.values.status ? anchor.values.op + anchor.values.status : "〔请选择状态属性条款〕")),
  eventPart: op("取关联事件的一次动作", { stage, moment }, a => "的" + optional(a.stage) + a.moment),
};
