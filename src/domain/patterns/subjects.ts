import { baseTerm, choice, chinese, defaulted, implicit, num, op, optional, optionalChoice, term } from "../operationSpec";

const object = term("对象", "objects", "塔", "对象");
const actor = term("主体", "actors", "该玩家", "身份", "名单", "对象");
const count = num("人数", "人", "2");
const which = choice("取样单位", "该次", "本次", "各次", "该批", "本批", "本轮", "该轮", "本击", "每次", "每个", "该", "各", "本", "每块", "未指定");
const at = choice("所在位置", "所在位置", "中心", "范围", "的位置", "落点", "边缘", "周围", "处", "前方", "后方", "未指定");
const event = term("事件", "events", "攻击");
const n = num("数量", "");
const unit = choice("单位", "个", "座", "颗", "把", "名", "道", "条", "种", "组", "台", "片");
const shape = choice("范围形状", "圆形", "扇形", "环形", "直线");
const category = term("分类", "objects", "标记");
const attribute = (title: string, first: string) => choice(title, first, ...["火", "冰", "雷", "风", "水", "土", "光", "暗"].filter(item => item !== first));
const periods = ["生效期间", "本轮内", "本次施放期间", "存续期间", "咏唱期间"];
const tags = { first: attribute("属性一", "火"), second: attribute("属性二", "冰"), third: attribute("属性三", "雷") };

export const subjects = {
  singleScope: op("指定取值所在的一次事件", { which: choice("发生范围", "该次", "本次", "本次施放", "本轮", "该轮", "上次施放", "本次判定", "本次命中", "本组", "各自本次", "对应一击") },
    a => a.which),
  subjectResult: op("使用方向、对象或区域结果", { object: term("对象", "regions", "该对象", "对象", "范围", "位置") }, a => a.object),
  subject: op("选择主体与指代", { which: choice("取样单位", "未指定", "该", "该次", "本次", "本轮", "本击", "对应", "每名", "每个", "各",
    "各次", "该批", "本批", "该轮", "每次", "本", "每块", "本组", "所有", "上一轮", "其他"),
    related: { ...baseTerm("关联项", "relations", "未指定", "对象", "名单", "身份"), optional: true },
    filter: optionalChoice("主体限定", "未指定", "存活", "死亡", "附近"),
    actor: baseTerm("主体", "actors", "玩家", "身份", "名单", "对象") }, (a, _, sources) => {
    const related = optional(a.related), filter = optional(a.filter);
    const member = sources?.actor === "名单" && Boolean(related || filter);
    const actor = member ? "玩家" : a.actor;
    const compact = (actor === "玩家" && ["台", "组", "端", "目标"].includes(related)) ||
      (related === "攻击" && actor === "目标" && !filter);
    const prefix = (member ? a.actor + "中" : "") + optional(a.which) + related;
    const link = related && !compact ? "的" : "";
    if (filter && sources?.actor && !member) return prefix + link + actor + "（" + filter + "）";
    if (related && filter === "附近") return prefix + "附近的" + actor;
    if (related && filter === "死亡") return prefix + link + "已死亡" + actor;
    const modifier = !related && (filter === "死亡" || member) ? filter + "的" : filter;
    return prefix + link + modifier + actor;
  }),
  membership: op("按事件或关系筛选", {
    when: choice("发生范围", "未指定", "本轮", "上一轮", "本次", "本组", "本击", "该次", "该", "每次判定"),
    state: choice("是否发生", "未指定", "已", "未"),
    voice: choice("参与方", "主体", "被动"),
    event: choice("关系或动作", "选中", "锁定", "命中", "受击", "参与", "持有", "承接", "有", "接触", "进入", "离开", "激活"),
    related: term("关联项", "relations", "未指定", "对象", "身份", "名单", "范围"),
    pool: term("候选", "people", "玩家", "名单", "身份", "对象"),
    format: choice("称呼", "成员", "取身份"),
  }, (a, _, sources) => {
    const prefix = optional(a.when) + (a.when === "每次判定" ? "的" : "") + optional(a.state);
    const relation = (a.voice === "被动" ? "被" + optional(a.related) : "") + a.event +
      (a.voice === "主体" ? optional(a.related) : "");
    const byRole = a.format === "取身份";
    const member = byRole ? "者" : "的玩家";
    if (sources?.pool === "名单") return a.pool + "中" + prefix + relation + member;
    if (byRole) return (a.pool === "玩家" && !sources?.pool ? "" : a.pool + "中的") + prefix + relation + member;
    return prefix + relation + "的" + a.pool;
  }),
  selectedObject: op("对象与限定", {
    which: choice("指代", "任一", "该", "每块", "每座", "所有", "本", "各", "每个", "其中一个", "另一个", "本次", "该次", "对应", "未指定"),
    place: term("所在位置", "positions", "未指定", "位置"),
    feature: choice("特征", "未指定", "非初始", "初始", "大", "小", "大型", "小型", "已激活的", "未激活的", "带标记的", "无标记的", "被吞噬的", "被击破的", "被选中的", "圆形", "扇形"),
    object: baseTerm("对象", "objects", "塔", "对象") },
    (a, _, sources) => (a.place === "场上" && !sources?.place ? a.place + optional(a.which) :
      optional(a.which) + optional(a.place) + (sources?.place ? "的" : "")) + optional(a.feature) + a.object),
  attached: op("主体所携对象", { actor, on: choice("关系", "身上", "附近的", "持有的", "连接的", "当前目标的", "召唤的"), object },
    a => a.actor + a.on + a.object),
  relativeOwner: op("对象关联的来源", { which, object, link: choice("关系", "所复制对象", "的持有者", "的初始目标", "所模仿对象", "的来源", "的对应对象") },
    a => optional(a.which) + a.object + a.link),
  objectLocation: op("按对象自身定位", { which, object, at }, a => optional(a.which) + a.object + optional(a.at)),
  actorLocation: op("按主体自身定位", { actor, at }, a => a.actor + optional(a.at)),
  relativeLocation: op("场地与几何布局", {
    base: choice("基准", "场地", "场中", "场心", "场地边缘", "首领周围", "目标周围"),
    layout: choice("位置", "上", "北侧", "南侧", "东侧", "西侧", "环形位置", "四角", "边缘", "正北", "正南", "内部", "外围", "未指定") },
    a => a.base + optional(a.layout)),
  eventLocation: op("事件位置或快照", { which, unit: choice("遍历", "未指定", "每个", "每处", "每条", "各个"),
    location: choice("位置", "攻击的范围", "命中区域", "命中位置", "记录位置", "落点", "记录原点", "锁定位置", "初始位置", "激活位置") },
    a => optional(a.which) + optional(a.unit) + a.location),
  vertices: op("多边形顶点", { group: choice("分组", "本组", "本轮", "本批", "未指定"), sides: num("顶点数", "个", "3") },
    a => optional(a.group) + chinese(a.sides) + "角布局的" + chinese(a.sides) + "个顶点"),
  friends: op("按阵营排除自身", { exclude: choice("是否含自己", "其他", "所有"), camp: choice("阵营", "友方", "敌方", "中立"),
    member: choice("成员", "玩家", "对象", "单位") }, a => a.exclude + a.camp + a.member),
  pairOfKinds: op("两类候选", { first: term("候选一", "objects", "塔"), second: term("候选二", "objects", "球体"),
    category }, a => a.first + "、" + a.second + "两种" + a.category),
  pairOfAttacks: op("两种攻击候选", { first: choice("分配一", "分散", "分摊", "均分", "单体"), firstShape: shape,
    second: choice("分配二", "分摊", "分散", "均分", "单体"), secondShape: choice("形状二", "扇形", "圆形", "直线", "环形") },
    a => a.first + a.firstShape + "与" + a.second + a.secondShape),
  counted: op("按单位计数", { n, unit: choice("单位", ...unit.options, "未指定"),
    object: defaulted(implicit(term("对象", "objects", "", "对象"), "不指定对象")),
    suffix: choice("用途", "未指定", "发动", "激活", "结算", "使用") },
    a => chinese(a.n) + optional(a.unit) + a.object + optional(a.suffix)),
  facing: op("按主体面向选取", { actor, relation: choice("关系", "面向", "背向", "正对", "远离", "靠近"), object },
    a => a.actor + a.relation + "的" + a.object),
  nearestOwn: op("按各自中心排序", { point: term("基准", "anchors", "自身", "位置", "对象", "身份"),
    order: choice("顺序", "最近", "最远"), count }, a => "离" + a.point + a.order + "的 " + a.count + " 人"),
  objectScope: op("按对象和批次限定", { object, time: choice("事件范围", "本次", "各次", "本轮", "每次", "本击", "本组", "首轮", "末次", "上次"),
    order: choice("顺序", "对象在前", "时间在前") },
    a => a.order === "对象在前" ? a.object + a.time : a.time + a.object),
  eventScope: op("按事件限定", { which, event }, a => optional(a.which) + optional(a.event)),
  actorScope: op("按个体限定", { actor, time: choice("事件范围", "本次", "各次", "本轮", "每次", "本击", "本组", "首轮", "末次") },
    a => a.actor + a.time),
  afterScope: op("定位前后关联判定", { event, when: choice("次序", "后", "前", "期间"), target: term("指定判定", "events", "复原") },
    a => a.event + a.when + "的" + a.target),
  lockedCount: op("读取指定人数", { mode: choice("取值", "锁定", "记录", "选出", "命中"), count },
    a => a.mode + "的" + chinese(a.count) + "人"),
  configuration: op("记录两种数量配置", { object, left: num("第一种数量", "个", "2"), first: term("类型一", "objects", "塔"),
    right: num("第二种数量", "个", "8"), second: term("类型二", "objects", "球体") },
    a => a.object + "配置（" + a.left + " 个" + a.first + "或 " + a.right + " 个" + a.second + "）"),
  twoSnapshots: op("同时记录两种值", { left: term("第一项", "values", "落点"), right: term("第二项", "values", "当前面向") },
    a => a.left + "与" + a.right),
  feature: op("记录部位属性", { object, property: choice("属性", "方向", "位置", "面向", "数量", "类型", "颜色", "顺序") },
    a => a.object + a.property),
  orderedValue: op("取值并记录对象次序", { value: term("第一项", "values", "受击类型"), which, object,
    order: choice("排序依据", "出现", "激活", "命中", "结算", "消失", "生成") },
    a => a.value + "及" + optional(a.which) + a.object + "的" + a.order + "次序"),
  deltaValue: op("取值并记录相对时间差", { value: term("第一项", "values", "类型"), object, stage: choice("基准", "首次", "上次", "末次"),
    event }, a => a.value + "及相对" + a.object + a.stage + a.event + "的时间差"),
  sumValue: op("在指定窗口累计", {
    when: choice("窗口", ...periods, "本次", "本轮", "本组", "本击", "本批", "上一轮"),
    quantity: choice("累计值", "受伤量", "恢复量", "有效恢复量", "伤害量", "命中次数", "触发次数", "移动距离", "累计量", "次数"),
    event: { ...defaulted(term("事件", "events", "命中")), when: { field: "quantity", value: "次数" } },
  }, a => {
    const quantity = a.quantity === "次数" ? a.event + "次数" : a.quantity;
    return a.when + (periods.includes(a.when) && quantity !== "累计量" ? "累计的" : "") + quantity;
  }),
};

export const objectPatterns = {
  objectState: op("数量与初始状态", { n, unit, feature: choice("状态", "未激活", "已激活", "向外扩张", "向内收缩", "移动", "固定", "亮起", "未亮起", "隐藏", "可见"), object },
    a => a.n + " " + a.unit + a.feature + "的" + a.object),
  persistence: op("独立性与移动方式", { group: choice("关系", "独立", "共享", "成组"), motion: choice("移动方式", "固定", "移动", "追踪", "旋转", "扩张", "收缩"), object },
    a => a.group + "的" + a.motion + a.object),
  threeKinds: op("三种对象分别生成", { first: term("对象一", "objects", "塔"), second: term("对象二", "objects", "球体"),
    third: term("对象三", "objects", "标记"), n, unit },
    a => a.first + "、" + a.second + "、" + a.third + "各 " + a.n + " " + a.unit),
  independently: op("分开或合并判定", { object, mode: choice("判定方式", "独立", "同时", "依次", "合并", "分别") },
    a => "各" + a.object + a.mode + "判定"),
  coordinate: op("方向基准", { property: choice("取值", "方向", "坐标", "朝向", "位置"),
    origin: choice("坐标系", "场地坐标", "持有者面向", "首领面向", "玩家面向", "生成时面向", "自身坐标") },
    a => a.property + "按" + a.origin + "确定"),
  twinAngle: op("一对对象的夹角", { object, point: term("基准", "anchors", "场心", "位置", "对象"), angle: num("夹角", "°", "90", "angle") },
    a => "两" + a.object + "相对" + a.point + "夹角为 " + a.angle + "°"),
  distribute: op("三类属性数量与相邻限制", { ...tags, n, unit, group: choice("对象关系", "同属性", "不同属性"), rule: choice("相邻关系", "相邻", "不相邻", "相对", "相间排列") },
    a => a.first + "、" + a.second + "、" + a.third + "各 " + a.n + " " + a.unit + "，" + a.group + a.rule),
};
