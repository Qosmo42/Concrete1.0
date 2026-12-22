import { coefficient, modifier } from "../modifiers";
import { choice, chinese, defaulted, num, op, optional, optionalChoice, term } from "../operationSpec";

const target = term("承受者", "people", "全员", "名单", "身份", "对象");
const source = term("来源", "actors", "首领", "身份", "对象");
const skill = term("技能", "skills", "范围攻击");
const object = term("对象", "objects", "塔", "对象");
const members = term("成员", "people", "参与者", "名单");
const count = num("人数", "人", "2");
const areaCheck = (initial: string) => ({
  when: choice("取样", "届时", "此时", "判定时", "命中时"),
  area: defaulted(term("区域", "regions", initial, "对象", "范围")),
  side: choice("位置", "内", "外"),
  pool: defaulted(term("候选", "people", "玩家", "身份", "名单")),
});
function inRegion(a: Record<string, string>, named: boolean) {
  return (named ? a.pool + "中" : "") + a.when + "在" + a.area + a.side + "的" + (named ? "玩家" : a.pool);
}
const shape = choice("形状", "圆形", "扇形", "直线", "环形");
const element = choice("属性", "未指定", "无属性", "火", "冰", "风", "土", "雷", "水", "光", "暗");
const school = choice("类型", "魔法", "物理", "物理斩击", "物理打击", "物理突刺", "特殊", "未指定");
const damage = { element, school };
const description = (a: Record<string, string>) => optional(a.element) + optional(a.school);
const width = num("全宽", "米", "10", "positive");
const effect = choice("分配", "分摊", "均分", "分别承受");
const share = choice("分配", "由线内玩家分摊", "由线内玩家均分", "各自承受", "未指定");
const distribution = (s: string) => optional(s) ? "，" + s : "";
const disposition = (name: string) => choice(name, "攻击", "分摊", "均分");
const orientation = (name: string) => choice(name, "圆形", "扇形", "直线", "环形");
const power = choice("强度", "即死级", "高额", "少量", "固定", "未指定");
const scope = choice("对象限定", "该", "各", "本", "每个", "未指定");

export const combat = {
  skipObjectCast: op("指定对象不发动技能", { scope, object, skill }, a => optional(a.scope) + a.object + "不发动「" + a.skill + "」"),
  strikeRegion: op("范围内伤害与属性简称", { target: term("承受者", "people", "范围内玩家", "名单", "身份"), ...damage },
    a => "对" + a.target + "造成" + description(a) + "伤害"),
  strike: op("来源对目标造成伤害", { source, target, ...damage },
    a => a.source + "对" + a.target + "造成" + description(a) + "伤害"),
  bySkill: op("承受指定技能伤害", { target, skill, power },
    a => a.target + "受到「" + a.skill + "」造成的" + optional(a.power) + "伤害"),
  groupHit: op("对象发动全体攻击", { scope, object, ...damage, area: choice("波及范围", "全体", "单体", "范围", "全屏") },
    a => optional(a.scope) + a.object + "发动" + optional(a.element) + a.area + optional(a.school) + "攻击"),
  inheritedHit: op("按对象属性造成伤害", { target, object, relation: choice("属性关系", "同属性", "相反属性", "不同属性") },
    a => "对" + a.target + "造成与" + a.object + a.relation + "的伤害"),
  amplifyHit: op("增减指定来源的伤害", { magnitude: choice("幅度", "大幅", "小幅", "未指定"), change: choice("变化", "提高", "降低"),
    scope, object, target, type: choice("伤害类别", "属性", "物理", "魔法", "未指定") },
    a => optional(a.magnitude) + a.change + optional(a.scope) + a.object + "对" + a.target + "造成的" + optional(a.type) + "伤害"),
  distributeHit: op("指定成员承担伤害", { members, effect, format: optionalChoice("表述", "伤害", "分配") },
    a => "由" + a.members + a.effect + (a.format === "伤害" ? "伤害" : "")),
  repeatedDamage: op("连续造成伤害", { target, ...damage }, a => "对" + a.target + "连续造成" + description(a) + "伤害"),
  hitModifier: op("首击或末击修正", { hit: choice("击次", "末击", "首击", "每击", "后续每击"), change: choice("变化", "提高", "降低", "翻倍", "减半", "乘"), factor: coefficient("change") },
    a => a.hit + "伤害" + modifier(a.change, a.factor)),
  centers: op("分别以多名目标为中心", { count, who: choice("目标", "目标", "玩家", "承接者", "治疗", "防护", "参与者"), shape,
    result: disposition("结算") }, a => "分别以" + chinese(a.count) + "名" + a.who + "为中心发动" + a.shape + a.result),
  atSelf: op("以指定主体为中心发动技能", { actor: term("主体", "actors", "持有者", "名单", "身份", "对象"), shape, skill },
    a => "以" + a.actor + "为中心发动" + a.shape + "攻击「" + a.skill + "」"),
  followPositions: op("按各自实时或记录位置攻击", {
    when: choice("位置", "当前位置", "锁定位置", "记录位置", "落点", "初始位置"), shape, ...damage },
    a => "以各自的" + a.when + "为中心发动" + a.shape + description(a) + "攻击"),
  strikeInterval: op("相邻各击间隔", { unit: choice("单位", "击", "轮", "次", "批", "组"), precision: choice("精度", "约", "精确"),
    seconds: num("间隔", "秒", "3", "positive") },
    a => "相邻两" + a.unit + (a.precision === "约" ? "约" : "") + "隔 " + a.seconds + " 秒"),
  typeBranch: op("按配置分流攻击", { size: num("命中配置数量", "个", "2"), kind: term("命中配置对象", "objects", "球体"), count,
    role: choice("成立时目标", "治疗", "防护", "进攻", "玩家", "目标"), firstShape: orientation("成立时形状"), yes: disposition("成立时结算"),
    others: term("否则目标", "people", "每名玩家", "名单"), secondShape: orientation("否则形状"), no: disposition("否则结算") },
    a => "若为 " + a.size + " 个" + a.kind + "，则以" + chinese(a.count) + "名" + a.role + "各自为中心发动" + a.firstShape + a.yes +
      "。否则，以" + a.others + "为中心各发动一次" + a.secondShape + a.no),
  oppositeKind: op("根据上次选取使用另一种", { action: choice("动作", "发动", "使用", "选取", "激活", "生成"),
    mode: choice("选取", "另一种", "同一种", "剩余的", "未被选中的"), type: term("类型", "objects", "扇形") },
    a => a.action + a.mode + a.type),
  lineToward: op("朝选定目标发动直线", { target, width: { ...width, label: "全宽（选填）", initial: "", optional: true }, ...damage, share },
    a => "朝" + a.target + "发动" + (a.width ? "宽 " + a.width + " 米的" : "") + "直线" + description(a) + "攻击" + distribution(a.share)),
  tracedLine: op("沿记录轨迹发动直线", { object, width, ...damage, mode: choice("遍历", "每条", "首条", "末条", "每处") },
    a => "沿" + a.mode + "记录的" + a.object + "各发动宽 " + a.width + " 米的直线" + description(a) + "攻击"),
  fromObjects: op("各对象朝各自目标发动扇形", { object, count, angle: num("开角", "°", "90", "angle"), ...damage },
    a => "由各" + a.object + "朝各自的" + chinese(a.count) + "名目标分别发动 " + a.angle + "° 扇形" + description(a) + "攻击"),
  hitRegion: op("重查区域内外玩家", { ...areaCheck("范围"), mode: choice("方式", "各自", "同时", "依次", "未指定") },
    (a, _, sources) => optional(a.mode) + "判定" + inRegion(a, sources?.pool === "名单")),
  repeatRegion: op("对区域内外玩家发动攻击", { ...areaCheck("该范围"), ...damage },
    (a, _, sources) => "对" + inRegion(a, sources?.pool === "名单") + "发动" + description(a) + "攻击"),
  parallelLine: op("成对或成组的直线攻击", { unit: choice("单位", "对", "组", "批"), mode: choice("时序", "同时", "依次"),
    direction: choice("方向", "向前", "向后", "向左", "向右", "向外", "向内"), n: num("直线数", "条", "2"), width, ...damage },
    a => "每" + a.unit + a.mode + a.direction + "发动" + chinese(a.n) + "条宽 " + a.width + " 米的直线" + description(a) + "攻击"),
  attackWhen: op("行动时的附带攻击", { event: term("事件", "events", "发动攻击"), target, radius: num("半径", "米", "2", "positive"), shape: choice("形状", "扇形", "圆形") },
    a => a.event + "时，朝" + a.target + "释放半径 " + a.radius + " 米的" + a.shape + "攻击"),
};
