// 78 张塔罗牌的数据。大阿卡纳用完整牌义，小阿卡纳用「牌组主题 + 数字/宫廷阶段」组合。
// 这里只做自我反思的提示，不构成医疗、法律、财务等专业意见。

const MAJORS = [
  {
    name: '愚者', symbol: '0', keywords: '开始 · 自由 · 未知',
    upright: '新的旅程和可能性正在打开，允许自己从零开始。',
    reversed: '想出发但还没准备好，或把冲动当成了自由。',
    advice: '先迈出最小的一步，别等所有条件都完美。',
  },
  {
    name: '魔术师', symbol: 'I', keywords: '创造 · 资源 · 主动',
    upright: '你手上的资源比想象中多，适合主动创造。',
    reversed: '工具很多但没有聚焦，先选一个真正要用的。',
    advice: '把想法写成今天能做完的第一步。',
  },
  {
    name: '女祭司', symbol: 'II', keywords: '直觉 · 安静 · 内在',
    upright: '答案在安静里，先听自己的直觉。',
    reversed: '信息太多或自我怀疑，先别急着下结论。',
    advice: '给自己十分钟不被打扰的安静。',
  },
  {
    name: '皇后', symbol: 'III', keywords: '滋养 · 丰盛 · 创造',
    upright: '照顾、丰盛和创造力正在流动。',
    reversed: '付出过头或忽略自己，先把滋养留给自己。',
    advice: '先照顾好身体，再照顾别人。',
  },
  {
    name: '皇帝', symbol: 'IV', keywords: '秩序 · 边界 · 承担',
    upright: '需要结构和边界，把规则立起来。',
    reversed: '控制太紧或结构僵化，留一点弹性。',
    advice: '先定一个可执行的边界。',
  },
  {
    name: '教皇', symbol: 'V', keywords: '学习 · 传统 · 指引',
    upright: '向有经验的人学习，或回到稳定的方法。',
    reversed: '规则不再适用，别为了正确而正确。',
    advice: '找一个你信任的人聊十分钟。',
  },
  {
    name: '恋人', symbol: 'VI', keywords: '选择 · 关系 · 价值',
    upright: '需要做出与价值观一致的选择。',
    reversed: '选择摇摆，或把决定交给了别人。',
    advice: '写下两个选项各自最坏的结果。',
  },
  {
    name: '战车', symbol: 'VII', keywords: '方向 · 自律 · 推进',
    upright: '方向明确，靠自律推进。',
    reversed: '用力过猛或方向偏了，先停下来校准。',
    advice: '先确认方向，再加速。',
  },
  {
    name: '力量', symbol: 'VIII', keywords: '勇气 · 温柔 · 稳定',
    upright: '温柔而坚定，你能稳住局面。',
    reversed: '硬撑或自我怀疑，先承认自己也会累。',
    advice: '用温和的方式对自己说一句实话。',
  },
  {
    name: '隐士', symbol: 'IX', keywords: '独处 · 反思 · 慢下来',
    upright: '需要独处和反思，慢一点会看得更清。',
    reversed: '躲得太久，或把孤独当成了答案。',
    advice: '给自己一段安静，但别切断联系。',
  },
  {
    name: '命运之轮', symbol: 'X', keywords: '周期 · 变化 · 转机',
    upright: '周期在转动，变化会带来新的位置。',
    reversed: '抗拒变化，或把偶然当成了命运。',
    advice: '先接受变化，再决定下一步。',
  },
  {
    name: '正义', symbol: 'XI', keywords: '诚实 · 权衡 · 责任',
    upright: '需要诚实、权衡和承担。',
    reversed: '判断失衡，或有些事还没说清。',
    advice: '把事实和责任分开写。',
  },
  {
    name: '倒吊人', symbol: 'XII', keywords: '换位 · 暂停 · 视角',
    upright: '换一个视角，暂时停下来是有意义的。',
    reversed: '卡住了却不肯换方向，或牺牲过度。',
    advice: '先暂停，问自己还能怎么解释这件事。',
  },
  {
    name: '死神', symbol: 'XIII', keywords: '结束 · 清理 · 新生',
    upright: '一个阶段结束，腾出空间给新的东西。',
    reversed: '抗拒结束，或旧事拖着不走。',
    advice: '先清理一件已经不再适合你的事。',
  },
  {
    name: '节制', symbol: 'XIV', keywords: '平衡 · 调和 · 耐心',
    upright: '需要平衡、调和和耐心。',
    reversed: '节奏失衡，或急于看到结果。',
    advice: '把节奏调慢一点，别一次做太多。',
  },
  {
    name: '恶魔', symbol: 'XV', keywords: '欲望 · 束缚 · 看见',
    upright: '看见欲望和束缚，才有选择。',
    reversed: '被习惯或恐惧绑住，先承认它。',
    advice: '写下你真正害怕失去的东西。',
  },
  {
    name: '塔', symbol: 'XVI', keywords: '打破 · 重建 · 真相',
    upright: '旧结构被打破，重建从此刻开始。',
    reversed: '害怕改变，或把危机压在心里。',
    advice: '先处理眼前最不稳的那一块。',
  },
  {
    name: '星星', symbol: 'XVII', keywords: '希望 · 疗愈 · 微光',
    upright: '希望和疗愈正在回来。',
    reversed: '暂时看不见希望，先守住一点微光。',
    advice: '做一件小而美的事，给自己一点恢复。',
  },
  {
    name: '月亮', symbol: 'XVIII', keywords: '想象 · 情绪 · 迷雾',
    upright: '情绪和想象很强，别把猜测当成事实。',
    reversed: '迷雾在散，或你开始看清不安的来源。',
    advice: '把担心写下来，再标出哪些是事实。',
  },
  {
    name: '太阳', symbol: 'XIX', keywords: '清晰 · 活力 · 好消息',
    upright: '清晰、活力和好消息正在靠近。',
    reversed: '光被挡住，或你对自己太苛刻。',
    advice: '允许自己高兴一下，再继续。',
  },
  {
    name: '审判', symbol: 'XX', keywords: '决定 · 召唤 · 复盘',
    upright: '该做决定了，听见内心的召唤。',
    reversed: '逃避决定，或反复审判自己。',
    advice: '给自己一个截止时间，然后选。',
  },
  {
    name: '世界', symbol: 'XXI', keywords: '完成 · 收尾 · 庆祝',
    upright: '一个周期完成，适合收尾和庆祝。',
    reversed: '还差最后一步，别急着宣告结束。',
    advice: '把最后一件收尾的事做完。',
  },
];

export const SUITS = [
  {
    key: 'wands', name: '权杖', element: '火', glyph: '✦',
    keywords: '行动 · 热情 · 创造',
    upright: '把热情落到具体行动上',
    reversed: '热情被消耗，或方向还不够明确',
    advice: '先做一件能让你动起来的小事',
  },
  {
    key: 'cups', name: '圣杯', element: '水', glyph: '☾',
    keywords: '情感 · 关系 · 直觉',
    upright: '先照顾真实感受，再处理事情',
    reversed: '情绪被压住，或关系里有没说出口的话',
    advice: '把感受说出来，别让别人猜',
  },
  {
    key: 'swords', name: '宝剑', element: '风', glyph: '⚔',
    keywords: '思考 · 沟通 · 判断',
    upright: '把问题说清楚，判断会变简单',
    reversed: '想太多或沟通卡住，容易钻牛角尖',
    advice: '先写下事实，再写你的解释',
  },
  {
    key: 'pentacles', name: '星币', element: '土', glyph: '◈',
    keywords: '现实 · 资源 · 身体',
    upright: '回到现实，照顾好资源和身体',
    reversed: '现实压力偏大，或投入没有落到该落的地方',
    advice: '先确认时间、钱和精力够不够',
  },
];

export const RANKS = [
  {
    name: '首牌', mark: 'A', keywords: '种子 · 机会',
    upright: '一个新的开始正在出现',
    reversed: '还没准备好开始，或机会被错过',
    advice: '先迈出最小的一步',
  },
  {
    name: '二', mark: '2', keywords: '平衡 · 选择',
    upright: '需要在两个方向之间做平衡',
    reversed: '摇摆太久，迟迟没有落点',
    advice: '先写下两个选项各自代价',
  },
  {
    name: '三', mark: '3', keywords: '合作 · 成形',
    upright: '合作和初步成果正在形成',
    reversed: '协作不畅，成果还没有成形',
    advice: '先找一个人一起推进',
  },
  {
    name: '四', mark: '4', keywords: '稳定 · 守住',
    upright: '结构稳定，适合守住已有节奏',
    reversed: '过于求稳，反而把自己困住',
    advice: '先确认哪些东西值得保留',
  },
  {
    name: '五', mark: '5', keywords: '摩擦 · 调整',
    upright: '会遇到摩擦，但也是一次调整',
    reversed: '冲突消耗了你，先别急着硬碰',
    advice: '先退半步，再看真正的问题',
  },
  {
    name: '六', mark: '6', keywords: '回正 · 修复',
    upright: '关系或节奏正在回到平衡',
    reversed: '旧问题反复，平衡还没真正建立',
    advice: '先处理最反复的那个旧问题',
  },
  {
    name: '七', mark: '7', keywords: '策略 · 耐心',
    upright: '需要用耐心和策略推进',
    reversed: '方向太多，注意力被分散',
    advice: '先只保留一个主线',
  },
  {
    name: '八', mark: '8', keywords: '加速 · 专注',
    upright: '进展加快，适合集中投入',
    reversed: '急着赶进度，容易忽略细节',
    advice: '先检查一遍最容易漏掉的细节',
  },
  {
    name: '九', mark: '9', keywords: '接近 · 坚持',
    upright: '已经接近完成，再坚持一下',
    reversed: '最后一公里让你疲惫，先稳住',
    advice: '把最后一步拆得更小',
  },
  {
    name: '十', mark: '10', keywords: '收尾 · 交接',
    upright: '一个阶段走到尾声，准备交接',
    reversed: '负担过重，需要放下一些东西',
    advice: '先放下一个不必你扛的事',
  },
  {
    name: '侍从', mark: 'P', keywords: '学习 · 好奇',
    upright: '以学习者的心态去尝试',
    reversed: '想得太多，做得太少',
    advice: '先允许自己做一次笨拙的尝试',
  },
  {
    name: '骑士', mark: 'N', keywords: '行动 · 推进',
    upright: '行动力强，适合主动推进',
    reversed: '冲得太快，方向还没校准',
    advice: '先确认方向，再踩油门',
  },
  {
    name: '王后', mark: 'Q', keywords: '照顾 · 成熟',
    upright: '用成熟的方式照顾局面',
    reversed: '过度操心，把自己放在最后',
    advice: '先把自己也放进照顾名单',
  },
  {
    name: '国王', mark: 'K', keywords: '掌控 · 负责',
    upright: '掌握资源，做决定并承担结果',
    reversed: '控制欲太强，或还没准备好负责',
    advice: '先明确你能承担到哪一步',
  },
];

export const TAROT_CARDS = [
  ...MAJORS.map((card, index) => ({
    id: 'major-' + index,
    name: card.name,
    symbol: card.symbol,
    arcana: '大阿卡纳',
    suit: 'major',
    suitName: '',
    keywords: card.keywords,
    upright: card.upright,
    reversed: card.reversed,
    advice: card.advice,
    glyph: '✦',
  })),
  ...SUITS.flatMap((suit) => RANKS.map((rank, index) => ({
    id: 'minor-' + suit.key + '-' + (index + 1),
    name: suit.name + rank.name,
    symbol: rank.mark,
    arcana: '小阿卡纳 · ' + suit.element,
    suit: suit.key,
    suitName: suit.name,
    keywords: suit.keywords + ' · ' + rank.keywords,
    upright: suit.upright + '，' + rank.upright + '。',
    reversed: suit.reversed + '，' + rank.reversed + '。',
    advice: suit.advice + '；' + rank.advice + '。',
    glyph: suit.glyph,
  }))),
];

export const TAROT_PICKS = 7;

