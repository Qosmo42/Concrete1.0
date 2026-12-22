import { choice, chinese, defaulted, num, op, optional, term } from "../operationSpec";

const object = term("对象", "objects", "塔", "对象");
const actor = term("主体", "actors", "受击者", "身份", "名单", "对象");
const point = term("基准", "anchors", "场心", "位置", "身份", "对象");
const unit = choice("单位", "个", "座", "名", "颗", "条", "对", "组", "把", "道");
const n = num("数量", "");
const movement = choice("移动", "突进", "传送", "移动", "跳跃", "滑行");
const order = choice("顺序", "出现", "出现的逆", "记录", "生成", "结算", "激活", "受击");
const axis = choice("基线", "中线", "南北轴", "东西轴", "对角线", "场心横线", "场心纵线");

export const spatial = {
  removeSome: op("移除指定数量的对象", { mode: choice("时序", "同时", "依次", "立即"), n, unit, object },
    a => a.mode + "移除这" + chinese(a.n) + a.unit + a.object),
  removeThis: op("移除当前对象", { which: choice("对象范围", "该", "本", "各", "每个"), object },
    a => "移除" + a.which + a.object),
  resetField: op("恢复场地和目标属性", { scene: term("要恢复的场地", "scenes", "初始场地"), actor,
    feature: choice("目标属性", "目标圈", "朝向", "体型", "仇恨"), extra: choice("附加规则", "身位要求", "可选中性", "碰撞体积", "未指定") },
    a => "恢复" + a.scene + "、" + a.actor + "的" + a.feature + (optional(a.extra) ? "与" + a.extra : "")),
  pause: op("对象移动状态", { object, change: choice("变化", "暂时停留", "停止移动", "继续移动", "开始移动", "加速", "减速", "转向") },
    a => "使该" + a.object + a.change),
  chase: op("开始追逐锁定对象", { actor, motion: choice("动作", "奔向", "远离", "追逐", "跟随", "面向"),
    target: term("目标", "actors", "目标", "名单", "身份", "对象") },
    a => a.actor + "开始" + a.motion + a.target),
  displace: op("按来源强制位移", { actor, point, direction: choice("方向", "向外", "向内", "向前", "向后", "向左", "向右"),
    move: choice("位移", "击飞", "击退", "拉近", "推动", "吹飞") },
    a => "将" + a.actor + "从" + a.point + a.direction + a.move),
  cut: op("沿指定轴切分场地", { axis, sides: choice("分区", "东西", "南北", "左右", "前后", "内外"), object },
    a => "沿" + a.axis + "分出" + a.sides + a.object),
  shift: op("各部分平移", { direction: choice("方向", "向外", "向内", "向前", "向后", "向左", "向右"), meters: num("距离", "米", "6", "positive") },
    a => "各" + a.direction + "平移 " + a.meters + " 米"),
  landing: op("按区域检查落点", { which: choice("范围", "新", "原", "该", "本", "未指定"), object,
    area: choice("判定区域", "可站区域", "危险区域", "边界", "覆盖范围"), value: choice("检查项", "落点", "当前位置", "移动路径", "终点") },
    a => "按" + optional(a.which) + a.object + "的" + a.area + "检查" + a.value),
  standable: op("更改对象可用性", { object, state: choice("变化", "不可站立", "可站立", "不可选中", "可选中", "不可通行", "可通行") },
    a => "令" + a.object + a.state),
  leftBehind: op("处理仍在指定区域的人", { pool: defaulted(term("候选", "people", "玩家", "名单", "身份")), object, location: choice("位置", "上", "内", "外", "附近"),
    result: choice("后果", "坠落死亡", "死亡", "受到伤害", "被击飞", "无法移动") },
    (a, _, source) => (source?.pool === "名单" ? a.pool + "中" : "") + "仍在" + (source?.object ? "" : "该") +
      a.object + a.location + "的" + (source?.pool === "名单" ? "玩家" : a.pool) + a.result),
  aroundObjects: op("指定起点沿旋向依次移动", { point, when: choice("取样时点", "读条时", "判定时", "命中时", "咏唱结束时"),
    start: choice("起始对象", "面向", "背向", "最近", "最远"), object,
    turn: choice("旋向", "顺时针", "逆时针"), movement, group: choice("分组", "本组", "本轮", "本批", "未指定"),
    end: choice("终点", "中心", "边缘", "所在位置") },
    a => "以" + a.point + "为基准，从" + a.when + a.start + "的" + a.object + "起，按" + a.turn + "顺序依次" + a.movement + "到" + optional(a.group) + "各" + a.object + a.end),
  spawnAt: op("在指定主体身边留下对象", { actor, position: choice("取样", "当时的位置", "当前位置", "初始位置", "落点", "记录位置"),
    n, unit, object }, a => "在" + a.actor + a.position + "留下" + chinese(a.n) + a.unit + a.object),
  spawnAlong: op("沿指定方向生成", { direction: term("方向", "directions", "此方向", "位置"), n, unit, object },
    a => "沿" + a.direction + "生成 " + a.n + " " + a.unit + a.object),
  orientation: op("方向是否跟随面向", { mode: choice("动态更新", "不随", "随"), actor,
    basis: choice("基准", "面向", "位置", "目标", "移动方向") },
    a => "方向" + a.mode + a.actor + a.basis + "改变"),
  across: op("两个方位分列生成", { first: term("方位一", "directions", "北侧"), second: term("方位二", "directions", "东侧"),
    mode: choice("时序", "依次", "同时", "交替"), n, unit, object },
    a => a.first + "和" + a.second + "各" + a.mode + "生成 " + a.n + " " + a.unit + a.object),
  pairBy: op("按相同事件配对", { when: choice("匹配条件", "同次生成", "同次激活", "同属性", "不同属性", "同一批次"),
    how: choice("组成", "一横一纵", "一左一右", "一内一外", "两个对象", "一前一后") },
    a => "将" + a.when + "的" + a.how + "记为一对"),
  activate: op("激活或熄灭一批对象", { action: choice("动作", "亮起", "激活", "熄灭", "移除"), n, unit, object },
    a => a.action + " " + a.n + " " + a.unit + a.object),
  coverage: op("分组覆盖要求", { n, property: choice("分类", "属性", "类型", "颜色", "标记", "状态"),
    rule: choice("要求", "都要出现", "不得同时出现", "必须各出现一次") },
    a => chinese(a.n) + "种" + a.property + a.rule),
  cooldown: op("跨轮重复限制", { count: num("相邻轮数", "轮", "2"), mode: choice("要求", "不得", "必须", "可以"),
    action: choice("动作", "亮起", "激活", "选取", "命中", "点名"), unit, object },
    a => "相邻" + chinese(a.count) + "轮" + a.mode + a.action + "同一" + a.unit + a.object),
};

export const playback = {
  multiRecord: op("记录整组和抽取的线段", { all: num("全选条数", "条", "2"),
    first: choice("全选线组", "对角线", "场心横纵线", "外侧线", "内侧线"),
    pool: num("候选条数", "条", "4"), second: choice("抽取线组", "外侧线", "内侧线", "对角线", "平行线"),
    method: choice("重复", "不重复", "允许重复", "未指定"), chosen: num("抽取条数", "条", "3"),
    third: choice("追加线组", "场心横纵线", "对角线", "外侧线", "内侧线"), more: num("追加条数", "条") },
    a => "记录" + chinese(a.all) + "条" + a.first + "、从" + chinese(a.pool) + "条" + a.second + "中" + optional(a.method) +
      "选出的" + chinese(a.chosen) + "条线、从" + a.third + "中选出的" + chinese(a.more) + "条线"),
  processGroups: op("按次序处理若干组", { order, n, unit, object },
    a => "按" + a.order + "顺序依次处理 " + a.n + " " + a.unit + a.object),
  takeSnapshots: op("逐个记录选取结果", { who: choice("指代", "他们", "各自", "所有目标", "参与者"),
    when: choice("时点", "此刻", "当时", "锁定时", "命中时", "结算时"), property: choice("属性", "位置", "面向", "身份", "范围") },
    a => "分别记录" + a.who + a.when + "的" + a.property),
  spawnEach: op("按记录逐点生成", { position: choice("位置", "每处", "每个落点", "每个记录位置", "每个目标处"), n, unit, object },
    a => a.position + "各生成 " + a.n + " " + a.unit + a.object),
  replayByOrder: op("按对象次序回放", { object, order, action: choice("回放", "重现对应攻击", "发动对应技能", "生成对应对象", "恢复对应状态") },
    a => "按" + a.object + a.order + "顺序" + a.action),
  takeSlice: op("仅处理首批或末批", { window: choice("界限", "本次切场前", "本轮结束前", "本组结束前", "本次判定时", "下次切场前"),
    stage: choice("截取", "先出现", "后出现", "先激活", "后激活"), n, unit, object },
    a => a.window + "只处理" + a.stage + "的 " + a.n + " " + a.unit + a.object),
  replayOffset: op("按相对记录重演", { basis: choice("依据", "时间差", "出现次序", "命中次序", "时间间隔"),
    action: choice("动作", "发动", "重现", "生成", "激活"), type: choice("事件类型", "攻击", "技能", "对象", "状态") },
    a => "按记录的" + a.basis + "依次" + a.action + "相应" + a.type),
};
