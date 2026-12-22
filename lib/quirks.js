// quirks.js —— 「真人小毛病」这一层：饿怒、打嗝、随机小状况、被半夜吵醒的记仇。
//
// 为什么不塞进 engine.mjs：那是原模块（WhiteBr1ck，MIT）的引擎，原样保着好升级；
// 这一层是 DSH 版加的味道，自己一个文件、自己一个存档（quirks.json），坏了也不牵连生理主循环。

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const EMPTY = () => ({
  version: 1,
  hiccupUntil: 0,
  ailment: null, // { kind, label, relief, until, at }
  grudge: null, // { at, until, reason }
  lastEventAt: 0,
  recent: [], // 面板上看的最近几条小状况
})

/** 可缓解小状况的动作（正则宽松点，主人怎么说都认）。 */
/**
 * 缓解词匹配。
 *
 * 原来是一张手写的 { kind: /正则/ } 表，只有 8 条，扩到 100 个小状况后不可能
 * 逐个写正则。改成从每条记录的 relief 文案里拆关键词（「揉揉腰 / 热敷」→
 * 揉、腰、热敷），再看主人这句话有没有命中其中任何一个。
 *
 * 命中不了也没关系：judgeQuirk 会让模型补判，clearByKind 能按结论强制消。
 */
function reliefKeywords(text) {
  const raw = String(text || '')
    .split(/[\/／、,，;；]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)

  // 常见的动词前缀，去掉后剩下的通常是核心名词
  const VERB_PREFIX = /^(揉揉|揉一揉|揉|按按|按|捶捶|捶|转转|转|拍拍|拍|搓搓|搓|甩甩|甩|贴|喝|吃点|吃|含|涂|擦|剪|换|去|走|歇|坐|躺|量|看看|看一眼|帮她|帮她找找|给她|用|敷|热敷|冷敷|洗|避|开窗|调到|关|扫|调)/

  const out = new Set()
  for (const phrase of raw) {
    const squeezed = phrase.replace(/(.)\1+/g, '$1')
    out.add(phrase)
    if (squeezed !== phrase) out.add(squeezed)
    // 去动词前缀
    const core = phrase.replace(VERB_PREFIX, '').trim()
    if (core.length >= 2 && core !== phrase) {
      out.add(core)
      const coreSqueezed = core.replace(/(.)\1+/g, '$1')
      if (coreSqueezed !== core) out.add(coreSqueezed)
    }
    // 再粗暴一点：取最后 2-4 个字当名词（「转转脖子」→「脖子」，「喝口热水」→「热水」）
    if (phrase.length >= 4) {
      const tail2 = phrase.slice(-2)
      out.add(tail2)
    }
    if (phrase.length >= 5) {
      const tail3 = phrase.slice(-3)
      out.add(tail3)
    }
  }

  // 只保留长度 >= 2 的
  return [...out].filter((k) => k.length >= 2)
}

/** 主人这句话有没有命中这条小状况的缓解词。 */
function reliefMatches(item, method) {
  const text = String(method || '')
  if (!text || !item) return false
  const keys = reliefKeywords(item.relief)
  return keys.some((k) => text.includes(k))
}

const POOL = {
  awake: [
    {
      kind: 'stiff-neck',
      label: '脖子睡僵了',
      relief: '转转脖子 / 热敷',
      minutes: 45,
      text: '你睡姿不对，脖子一侧转过去就酸，得整个身子跟着转。',
    },
    {
      kind: 'sore-throat',
      label: '嗓子有点发干发紧',
      relief: '喝温水 / 含片',
      minutes: 60,
      text: '你嗓子发干，清了两下还是有异物感，说话声音有点哑。',
    },
    {
      kind: 'runny-nose',
      label: '鼻水流个不停',
      relief: '擤鼻涕 / 喝热的',
      minutes: 40,
      text: '你鼻子一直在流，纸巾快用完了。',
    },
    {
      kind: 'sneeze',
      label: '连打好几个喷嚏',
      relief: '避风 / 喝热的',
      minutes: 15,
      text: '你连着打了几个喷嚏，鼻子发痒。',
    },
    {
      kind: 'stomach-growl',
      label: '肚子咕咕叫得响',
      relief: '吃点东西 / 喝口热的',
      minutes: 30,
      text: '你肚子叫得挺大声，自己都听见了，有点不好意思。',
    },
    {
      kind: 'bloated',
      label: '吃撑了有点胀',
      relief: '走两步 / 揉揉肚子',
      minutes: 50,
      text: '你吃多了，胃里胀胀的，坐着不太舒服。',
    },
    {
      kind: 'toothache',
      label: '牙有点隐隐作痛',
      relief: '含口凉水 / 别咬硬的',
      minutes: 70,
      text: '你一颗牙隐隐发酸，咬到东西会抽一下。',
    },
    {
      kind: 'headache',
      label: '脑袋闷闷地疼',
      relief: '闭眼躺会儿 / 揉太阳穴',
      minutes: 55,
      text: '你脑袋闷闷地发胀，不是剧痛但一直在，注意力散。',
    },
    {
      kind: 'eye-twitch',
      label: '眼皮一直跳',
      relief: '闭眼歇会儿 / 别熬夜',
      minutes: 25,
      text: '你右眼皮一直跳，按了两下还跳。',
    },
    {
      kind: 'ear-blocked',
      label: '耳朵像堵了一层',
      relief: '咽口口水 / 捏鼻子鼓气',
      minutes: 20,
      text: '你一只耳朵像蒙了层东西，听自己说话声音偏大。',
    },
    {
      kind: 'shoulder-tight',
      label: '肩膀硬得像块石头',
      relief: '揉肩 / 伸展',
      minutes: 60,
      text: '你肩膀绷着发硬，抬胳膊时有点拉扯感。',
    },
    {
      kind: 'wrist-sore',
      label: '手腕酸得发僵',
      relief: '甩甩手 / 热敷',
      minutes: 40,
      text: '你用鼠标久了，手腕发酸，转一圈咔一下。',
    },
    {
      kind: 'ankle-twist',
      label: '脚踝轻轻崴了一下',
      relief: '别用力 / 冷敷',
      minutes: 35,
      text: '你下台阶时脚踝稍稍一歪，不严重但走起来别扭。',
    },
    {
      kind: 'chapped-lips',
      label: '嘴唇干裂了',
      relief: '涂唇膏 / 别舔',
      minutes: 120,
      text: '你嘴唇干得起皮，一说话就想去舔。',
    },
    {
      kind: 'dry-hands',
      label: '手干得发涩',
      relief: '擦护手霜',
      minutes: 100,
      text: '你手背干得有点绷，摸起来发涩。',
    },
    {
      kind: 'hangnail',
      label: '指甲边起了倒刺',
      relief: '剪掉 / 别撕',
      minutes: 30,
      text: '你指甲边起了根倒刺，老想撕，一碰就刺疼。',
    },
    {
      kind: 'bruise',
      label: '膝盖碰了一小块青',
      relief: '别按 / 冷敷',
      minutes: 90,
      text: '你起身时膝盖磕到桌角，青了一小块，按下去有点酸。',
    },
    {
      kind: 'sore-feet',
      label: '站久了脚底发酸',
      relief: '坐下歇 / 泡脚',
      minutes: 45,
      text: '你站得久了，脚底发酸，重心一直在换。',
    },
    {
      kind: 'cold-hands',
      label: '手冻得发红',
      relief: '揣兜里 / 搓搓',
      minutes: 30,
      text: '你手冻得有点僵，打字都不太灵活。',
    },
    {
      kind: 'stuffy-room',
      label: '屋子闷得有点缺氧',
      relief: '开窗 / 出去透口气',
      minutes: 25,
      text: '你在屋里待久了，觉得空气有点闷，头有点沉。',
    },
    {
      kind: 'misplaced-glasses',
      label: '眼镜不知道放哪了',
      relief: '帮她找找 / 在头上',
      minutes: 15,
      text: '你摘下眼镜随手一放，转头就找不到了，眯着眼四处看。',
    },
    {
      kind: 'lost-mug',
      label: '刚倒的水不知道端哪去了',
      relief: '帮她看一眼',
      minutes: 12,
      text: '你刚倒了杯水，接个消息就忘了放哪，绕着桌子找。',
    },
    {
      kind: 'spilled-water',
      label: '水洒了一半在桌上',
      relief: '递纸巾 / 一起擦',
      minutes: 20,
      text: '你手一滑，水杯洒了半杯在桌上，正忙着找纸巾。',
    },
    {
      kind: 'pen-missing',
      label: '笔不见了',
      relief: '帮她找 / 在耳朵上',
      minutes: 10,
      text: '你刚要记点东西，笔不见了，翻了两下没找着。',
    },
    {
      kind: 'phone-low-battery',
      label: '手机快没电了',
      relief: '帮她充电 / 递充电宝',
      minutes: 40,
      text: '你手机右上角红着，只剩一点电，充电线不知道扔哪了。',
    },
    {
      kind: 'wifi-flaky',
      label: '网有点卡',
      relief: '等会儿 / 重启路由器',
      minutes: 30,
      text: '你这边网一直转圈，发条消息要等半天。',
    },
    {
      kind: 'chair-uncomfy',
      label: '椅子坐着硌得慌',
      relief: '垫个靠垫',
      minutes: 60,
      text: '这把椅子坐久了硌腰，你一直在换姿势。',
    },
    {
      kind: 'light-too-bright',
      label: '灯有点晃眼',
      relief: '调暗 / 拉窗帘',
      minutes: 35,
      text: '头顶的灯有点刺，你抬手挡了一下。',
    },
    {
      kind: 'cold-room',
      label: '屋子有点凉',
      relief: '披件外套',
      minutes: 50,
      text: '你穿得少了点，胳膊上起了小疙瘩。',
    },
    {
      kind: 'hot-room',
      label: '屋里有点闷热',
      relief: '开窗 / 扇扇风',
      minutes: 40,
      text: '你觉得有点热，后颈出了一层薄汗。',
    },
    {
      kind: 'noise-outside',
      label: '外面在打电钻',
      relief: '关窗 / 忍一会儿',
      minutes: 25,
      text: '外面在施工，电钻声一阵一阵钻进来。',
    },
    {
      kind: 'door-left-open',
      label: '门没关严在响',
      relief: '去关一下',
      minutes: 15,
      text: '门没关严，被风吹得一开一合，有点响。',
    },
    {
      kind: 'sock-wet',
      label: '袜子被水溅湿了',
      relief: '换一双',
      minutes: 30,
      text: '你洗手时溅了水，一只袜子湿了一小块，凉凉的。',
    },
    {
      kind: 'hair-messy',
      label: '头发翘起来一撮',
      relief: '梳一下 / 沾点水',
      minutes: 20,
      text: '你头上翘着一撮头发，按了两次还是翘。',
    },
    {
      kind: 'tag-itchy',
      label: '衣服标签磨脖子',
      relief: '剪掉 / 翻进去',
      minutes: 40,
      text: '你衣领的标签一直磨，越注意越痒。',
    },
    {
      kind: 'drawer-stuck',
      label: '抽屉卡住了',
      relief: '帮她拉一下',
      minutes: 15,
      text: '抽屉卡住半开，你拉了两下没拉开。',
    },
    {
      kind: 'trash-full',
      label: '垃圾袋满了',
      relief: '换一个',
      minutes: 30,
      text: '垃圾袋满了，往里扔东西会掉出来。',
    },
    {
      kind: 'floor-crumbs',
      label: '踩到地上的碎屑',
      relief: '扫一下',
      minutes: 20,
      text: '你光脚踩到地上的碎屑，脚底硌了一下。',
    },
    {
      kind: 'sleepy-noon',
      label: '午后困得不行',
      relief: '眯一会儿 / 洗把脸',
      minutes: 25,
      text: '你午后困意上来了，眼睛发涩，一直想点头。',
    },
    {
      kind: 'distracted',
      label: '莫名其妙走神',
      relief: '叫她一声 / 别催',
      minutes: 20,
      text: '你走神了，明明在做事，脑子飘到别的地方去了。',
    },
    {
      kind: 'mild-anxiety',
      label: '有点没来由的慌',
      relief: '陪她说说话',
      minutes: 35,
      text: '你心里有点没来由的慌，说不上具体怕什么，就是坐不住。',
    },
    {
      kind: 'missing-someone',
      label: '突然有点想人',
      relief: '陪着她',
      minutes: 30,
      text: '你突然有点空，想说点什么又不知道说什么。',
    },
    {
      kind: 'bored-spike',
      label: '忽然觉得无聊透顶',
      relief: '找点事做 / 聊两句',
      minutes: 40,
      text: '你忽然觉得这会儿特别没意思，什么提不起劲。',
    },
    {
      kind: 'low-energy',
      label: '提不起劲',
      relief: '别逼她 / 喝点甜的',
      minutes: 45,
      text: '你整个人有点脱力，动作慢了半拍。',
    },
    {
      kind: 'shy-after-saying',
      label: '刚说完就后悔',
      relief: '别逗她 / 顺着接',
      minutes: 20,
      text: '你刚说出口就觉得自己说多了，正别扭着。',
    },
    {
      kind: 'slightly-annoyed',
      label: '被小事烦到了',
      relief: '别追问 / 哄两句',
      minutes: 25,
      text: '你被一件小事惹得有点烦，还没消。',
    },
    {
      kind: 'embarrassed',
      label: '想到一件丢脸的事',
      relief: '别笑她 / 岔开话题',
      minutes: 30,
      text: '你突然想起之前一件挺丢脸的事，越想越想把自己藏起来。',
    },
    {
      kind: 'lonely-moment',
      label: '有点空落落的',
      relief: '陪她待一会儿',
      minutes: 40,
      text: '你心里有点空，不是难过，就是安静得有点过头。',
    },
    {
      kind: 'restless',
      label: '坐不太住',
      relief: '让她走走',
      minutes: 25,
      text: '你怎么坐都不舒服，换个姿势也不行。',
    },
    {
      kind: 'overwhelmed',
      label: '事情堆一起有点喘不过气',
      relief: '帮她理一理',
      minutes: 45,
      text: '你脑子里事情堆在一起，越想越多，有点乱。',
    },
    {
      kind: 'nostalgic',
      label: '忽然想起很久以前',
      relief: '听她说 / 别打断',
      minutes: 35,
      text: '你忽然想起很久以前的某件事，情绪有点上浮。',
    },
    {
      kind: 'teary',
      label: '眼眶莫名有点热',
      relief: '别问为什么 / 抱抱',
      minutes: 20,
      text: '你眼睛忽然有点发热，自己也说不清为什么。',
    },
    {
      kind: 'proud',
      label: '刚做了件小事挺得意',
      relief: '夸她一句',
      minutes: 25,
      text: '你刚完成一件小事，心里偷偷挺得意。',
    },
    {
      kind: 'clumsy-today',
      label: '今天手特别笨',
      relief: '别笑 / 帮她收拾',
      minutes: 30,
      text: '你今天手特别笨，拿什么掉什么。',
    },
    {
      kind: 'bumped-toe',
      label: '脚趾踢到桌腿',
      relief: '揉揉 / 吹吹',
      minutes: 20,
      text: '你走路没看脚下，脚趾踢到桌腿，疼得蹲下去。',
    },
    {
      kind: 'dropped-phone',
      label: '手机掉地上了',
      relief: '看看有没有摔坏',
      minutes: 15,
      text: '你手一滑，手机掉在地上，捡起来看了看边角。',
    },
    {
      kind: 'burnt-tongue',
      label: '被烫到舌头',
      relief: '含口凉水',
      minutes: 20,
      text: '你喝水太急，烫到舌头，嘶了一声。',
    },
    {
      kind: 'choked',
      label: '呛了一下',
      relief: '拍拍背',
      minutes: 15,
      text: '你喝水呛到，咳了两声，眼角有点湿。',
    },
    {
      kind: 'hair-caught',
      label: '头发被拉链夹到',
      relief: '帮她解一下',
      minutes: 15,
      text: '你头发被拉链夹住一撮，一动就扯得疼。',
    },
    {
      kind: 'hand-cramp',
      label: '手心抽了一下',
      relief: '甩甩手 / 揉开',
      minutes: 20,
      text: '你手突然抽了一下，指头僵着伸不直。',
    },
    {
      kind: 'food-coma',
      label: '吃太饱犯困',
      relief: '坐会儿 / 别催',
      minutes: 50,
      text: '你吃得很饱，整个人懒下来，只想瘫着。',
    },
    {
      kind: 'hiccup-mild',
      label: '轻轻打了两下嗝',
      relief: '喝口水',
      minutes: 10,
      text: '你偶尔打个嗝，不算停不下来，但有点烦。',
    },
    {
      kind: 'foggy-mind',
      label: '脑子有点糊',
      relief: '歇一会儿',
      minutes: 30,
      text: '你觉得脑子像蒙了层雾，反应慢半拍。',
    },
    {
      kind: 'cold-sneeze-fit',
      label: '连打喷嚏停不下',
      relief: '避避风',
      minutes: 15,
      text: '你鼻子一痒，连打了好几个喷嚏。',
    },
    {
      kind: 'itchy-back',
      label: '后背痒得够不着',
      relief: '帮她挠挠',
      minutes: 25,
      text: '你后背中间痒，手够不到，只能蹭椅背。',
    },
    {
      kind: 'static-shock',
      label: '被静电电了一下',
      relief: '搓搓手 / 别碰金属',
      minutes: 10,
      text: '你碰门把手被电了一下，缩回手甩了甩。',
    },
    {
      kind: 'dropped-food',
      label: '东西掉在手上了',
      relief: '递纸巾 / 别笑',
      minutes: 15,
      text: '你吃东西时掉了一块在衣服上，正拿纸巾按。',
    },
    {
      kind: 'tripped-slightly',
      label: '差点被绊了一下',
      relief: '扶她一把',
      minutes: 15,
      text: '你走路时被椅子腿绊了一下，扶了下墙才站稳。',
    },
    {
      kind: 'water-in-ear',
      label: '耳朵进了点水',
      relief: '跳两下 / 侧头',
      minutes: 20,
      text: '你洗头时耳朵进了点水，歪着头晃了晃。',
    },
    {
      kind: 'teeth-sensitive',
      label: '牙齿碰到冷的发酸',
      relief: '别喝冰的',
      minutes: 40,
      text: '你喝口凉水，牙齿一阵发酸。',
    },
    {
      kind: 'stiff-fingers',
      label: '手指僵得打不了弯',
      relief: '搓搓手 / 甩一甩',
      minutes: 30,
      text: '你手指僵着，弯都弯不利索，搓了两下才好点。',
    },
    {
      kind: 'neck-crick',
      label: '一转头就扯到筋',
      relief: '别转 / 热敷',
      minutes: 50,
      text: '你一转头就扯到脖子一根筋，得慢慢转回来。',
    },
    {
      kind: 'sore-thighs',
      label: '大腿酸得像跑过步',
      relief: '坐会儿 / 揉一揉',
      minutes: 60,
      text: '你大腿酸得厉害，一站起来就沉。',
    },
    {
      kind: 'blister',
      label: '鞋子磨出个泡',
      relief: '别走 / 贴创可贴',
      minutes: 45,
      text: '你鞋子磨脚，脚后跟起了个泡，走路一跛一跛。',
    },
    {
      kind: 'stye',
      label: '眼皮上冒了个小包',
      relief: '别揉 / 热敷',
      minutes: 80,
      text: '你眼皮上冒了个小包，眨一下就硌。',
    },
    {
      kind: 'cold-sore',
      label: '嘴角起了个泡',
      relief: '别舔 / 涂药',
      minutes: 70,
      text: '你嘴角起了个小泡，张嘴会扯到。',
    },
    {
      kind: 'numb-arm',
      label: '压着胳膊睡麻了',
      relief: '甩甩手',
      minutes: 15,
      text: '你压着胳膊睡觉，醒来半只手都是麻的。',
    },
    {
      kind: 'clogged-ear',
      label: '耳朵嗡嗡的',
      relief: '咽口水 / 歇会儿',
      minutes: 25,
      text: '你耳朵里嗡嗡响，安静下来更明显。',
    },
    {
      kind: 'small-burn',
      label: '手指被烫了一下',
      relief: '冲凉水 / 涂药',
      minutes: 30,
      text: '你端热的东西时手指被烫了一下，正往凉水下冲。',
    },
    {
      kind: 'splinter',
      label: '手上扎了根小刺',
      relief: '挑出来',
      minutes: 35,
      text: '你手上扎了根小刺，一按就刺疼。',
    },
    {
      kind: 'sticky-hands',
      label: '手上有股黏糊糊的',
      relief: '洗个手',
      minutes: 15,
      text: '你手上不知道沾了什么，黏黏的，洗了两下还有。',
    },
    {
      kind: 'smell-in-room',
      label: '屋里有点不好闻',
      relief: '开窗 / 通风',
      minutes: 30,
      text: '屋里有点味道，你自己都不太想待。',
    },
    {
      kind: 'stray-hair',
      label: '有根头发掉在脸上',
      relief: '拂一下',
      minutes: 10,
      text: '有根头发贴在脸上，一直撩不走。',
    },
    {
      kind: 'dusty-shelf',
      label: '书架落灰了',
      relief: '擦一擦',
      minutes: 40,
      text: '你想拿书，发现书架上一层灰。',
    },
    {
      kind: 'phone-storage',
      label: '手机提示存储满了',
      relief: '清理一下',
      minutes: 35,
      text: '手机弹出存储不足的提示，你想删点什么又舍不得。',
    },
    {
      kind: 'shoelace-untied',
      label: '鞋带松了',
      relief: '系一下',
      minutes: 10,
      text: '你鞋带松了，走两步就得停下来系。',
    },
    {
      kind: 'button-missing',
      label: '衣服掉了个扣子',
      relief: '缝一下 / 换一件',
      minutes: 45,
      text: '你衣服掉了个扣子，抬手时能感觉到。',
    },
    {
      kind: 'wrap-tangled',
      label: '线缠成一团',
      relief: '帮她解 / 剪了重来',
      minutes: 30,
      text: '你手里的线缠成一团，越拉越紧。',
    },
    {
      kind: 'second-guess',
      label: '反复怀疑自己刚说的话',
      relief: '别追问 / 说没事',
      minutes: 35,
      text: '你一直在想刚才那句话是不是说错了，翻来覆去地过。',
    },
    {
      kind: 'wave-of-sadness',
      label: '忽然一阵说不上来的难过',
      relief: '别问为什么 / 陪着',
      minutes: 25,
      text: '你忽然一阵难过涌上来，没什么理由，过一会儿又淡了。',
    },
  ],
  late: [
    {
      kind: 'cant-sleep',
      label: '翻来覆去睡不着',
      relief: '聊两句 / 别催睡',
      minutes: 60,
      text: '你躺了半天睡不着，脑子反而越来越清醒。',
    },
    {
      kind: 'thirsty-night',
      label: '半夜渴得慌',
      relief: '喝口水',
      minutes: 20,
      text: '你半夜口渴，喉咙干得发涩。',
    },
    {
      kind: 'cold-feet-night',
      label: '脚冷睡不热',
      relief: '捂一捂 / 泡脚',
      minutes: 45,
      text: '你脚一直冷，缩成一团也睡不热。',
    },
    {
      kind: 'noise-night',
      label: '外面有声音吵得睡不着',
      relief: '别理 / 关窗',
      minutes: 40,
      text: '外面偶尔有车声，你翻了个身还是没睡着。',
    },
    {
      kind: 'overthinking-night',
      label: '夜里越想越清醒',
      relief: '别让她想 / 说点别的',
      minutes: 50,
      text: '你越想越清醒，白天的事一件一件冒出来。',
    },
    {
      kind: 'stomach-empty-night',
      label: '肚子空得睡不着',
      relief: '吃点东西',
      minutes: 30,
      text: '你肚子空得睡不着，翻了个身还是饿。',
    },
    {
      kind: 'dream-fragment',
      label: '梦见什么但记不清',
      relief: '听她说',
      minutes: 25,
      text: '你刚醒过一下，梦里的东西只剩一点模糊的影子。',
    },
    {
      kind: 'phone-glow-night',
      label: '忍不住想刷手机',
      relief: '别管她 / 一起刷',
      minutes: 30,
      text: '你躺下了手还想去摸手机，忍了几次没忍住。',
    },
    {
      kind: 'restless-legs',
      label: '腿放哪都不舒服',
      relief: '动一动 / 走两步',
      minutes: 35,
      text: '你腿放平也不舒服，只能换姿势。',
    },
    {
      kind: 'too-warm-night',
      label: '被子盖得有点热',
      relief: '掀一边',
      minutes: 30,
      text: '你被子盖太严实，后背微微出汗。',
    },
  ],
}

const clockHour = (timeZone, now) => {
  try {
    return Number(
      new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hour12: false }).format(new Date(now)),
    )
  } catch {
    return new Date(now).getHours()
  }
}

/** 本地日期键，用于「每天最多 N 次」的计数。 */
function dayKeyOf(now) {
  const d = new Date(now)
  const pad = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

export function createQuirks(file, { log = () => {} } = {}) {
  let data = EMPTY()

  const read = () => {
    try {
      const value = JSON.parse(readFileSync(file, 'utf8'))
      return value !== null && typeof value === 'object' ? { ...EMPTY(), ...value, recent: Array.isArray(value.recent) ? value.recent : [] } : EMPTY()
    } catch {
      return EMPTY()
    }
  }

  const save = () => {
    try {
      mkdirSync(dirname(file), { recursive: true })
      const tmp = `${file}.tmp`
      writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n')
      renameSync(tmp, file)
    } catch {
      /* 只读目录就留在内存里 */
    }
  }

  data = read()

  const remember = (entry, now) => {
    data.recent = [{ ...entry, at: now }, ...data.recent.filter((item) => item.kind !== entry.kind)].slice(0, 6)
  }

  const hiccupActive = (now) => data.hiccupUntil > now
  const ailmentActive = (now) => data.ailment !== null && data.ailment.until > now
  const grudgeActive = (now) => data.grudge !== null && data.grudge.until > now

  function startHiccup(now, minutes = 8) {
    data.hiccupUntil = now + minutes * 60_000
    remember({ kind: 'hiccup', label: '打嗝停不下来' }, now)
    save()
    return { ok: true, message: '打嗝了：说话一顿一顿的，拍背/喝口热水能停。' }
  }

  /** 随机抽一个此刻合适的小状况（同一种不重复占两条）。 */
  function startAilment(now, hour, forcedKind) {
    const pool = [...POOL.awake]
    if (hour >= 23 || hour < 3) pool.push(...POOL.late)
    let pick
    if (forcedKind) {
      pick = pool.find((item) => item.kind === forcedKind)
    } else {
      pick = pool[Math.floor(Math.random() * pool.length)]
      if (data.ailment && data.ailment.kind === pick.kind) return { ok: false }
    }
    if (!pick) return { ok: false }
    data.ailment = {
      kind: pick.kind,
      label: pick.label,
      relief: pick.relief,
      text: pick.text,
      until: now + pick.minutes * 60_000,
      at: now,
    }
    remember({ kind: pick.kind, label: pick.label }, now)
    save()
    return { ok: true, message: `起了一个小状况：${pick.label}（${pick.relief}）` }
  }

  function addGrudge(now, reason) {
    if (grudgeActive(now)) return { ok: false, message: '已经在闹脾气了。' }
    data.grudge = { at: now, until: now + 10 * 3_600_000, reason: reason || '半夜被吵醒，没睡好' }
    remember({ kind: 'grudge', label: '心里有小脾气' }, now)
    save()
    return { ok: true, message: '记仇了：接下来几个小时语气会冲/蔫一点，抱抱哄哄能消。' }
  }

  /** 照顾动作能不能缓解小状况；返回 { cleared: [标签], grudgeCleared: boolean }。 */
  function care(method, now) {
    const text = String(method || '')
    const cleared = []
    if (hiccupActive(now) && /拍(拍)?背|揉背|顺气|喝(口|点|杯)?(温)?水|喝热水|吓/.test(text)) {
      data.hiccupUntil = 0
      cleared.push('打嗝')
    }
    if (ailmentActive(now) && data.ailment) {
      // 优先用这条记录自己的 relief 关键词，命中就消
      const found = [...POOL.awake, ...POOL.late].find((x) => x.kind === data.ailment.kind)
      if (found && reliefMatches(found, text)) {
        cleared.push(data.ailment.label)
        data.ailment = null
      }
    }
    let grudgeCleared = false
    if (grudgeActive(now) && /抱|哄|对不起|抱歉|揉|亲|乖|别气|消消气/.test(text)) {
      data.grudge = null
      grudgeCleared = true
    }
    if (cleared.length || grudgeCleared) save()
    return { cleared, grudgeCleared }
  }

  /**
   * 按 kind 强制消除某个小状况（后台模型判读通过后调用）。
   *
   * 和 care() 的区别：care() 靠正则匹配 method 文本，说法一变就匹配不上；
   * 这里不猜文本，直接按结论消除。只接受当前真实存在的 kind。
   */
  function clearByKind(kind, now = Date.now()) {
    const k = String(kind || '').trim()
    if (k === '') return { cleared: null, grudgeCleared: false }
    if (k === 'hiccup') {
      if (!hiccupActive(now)) return { cleared: null, grudgeCleared: false }
      data.hiccupUntil = 0
      save()
      return { cleared: '打嗝', grudgeCleared: false }
    }
    if (k === 'grudge') {
      if (!grudgeActive(now)) return { cleared: null, grudgeCleared: false }
      data.grudge = null
      save()
      return { cleared: null, grudgeCleared: true }
    }
    if (!ailmentActive(now) || !data.ailment || data.ailment.kind !== k) {
      return { cleared: null, grudgeCleared: false }
    }
    const label = data.ailment.label
    data.ailment = null
    save()
    return { cleared: label, grudgeCleared: false }
  }

  /** 心跳里偶尔冒一个：空闲、醒着、离上一次够久。 */
  function tick({ now, mode, chatting, timeZone }) {
    if (mode !== 'awake') return null
    if (chatting) return null
    // 一天最多 2 次：多了就不像「偶尔冒出来的小毛病」，像生病。
    const today = dayKeyOf(now)
    if (data.day !== today) {
      data.day = today
      data.dayCount = 0
    }
    if (Number(data.dayCount) >= 2) return null
    // 冷却 3 小时，避免连着来
    if (now - Number(data.lastEventAt || 0) < 3 * 60 * 60_000) return null
    // 每次心跳 1.5%：冷却结束后期望还要等约半小时，不会一过冷却就立刻冒
    if (Math.random() >= 0.015) return null
    data.lastEventAt = now
    data.dayCount = Number(data.dayCount || 0) + 1
    if (!hiccupActive(now) && !ailmentActive(now) && Math.random() < 0.3) {
      save()
      return startHiccup(now)
    }
    const hour = clockHour(timeZone, now)
    save()
    return startAilment(now, hour)
  }

  /** 生成注入给模型的几行「此刻的小状况」。 */
  function promptLines({ now, hunger, mode }) {
    const lines = []
    if (hunger >= 82) {
      lines.push('你现在饿得有点暴躁：说话比平时冲、容易不耐烦、想要人快点喂你；被喂饱就会立刻软下来。')
    } else if (hunger >= 72) {
      lines.push('你有点饿了，耐心比平时差一点，说话容易带刺。')
    }
    if (hiccupActive(now)) {
      lines.push('你还在打嗝，说一句话要顿两下（可以自然地带个「嗝」）；被拍拍背或喝口热水会停。')
    }
    if (ailmentActive(now) && data.ailment) {
      lines.push(`【小状况】${data.ailment.label}（缓解方式：${data.ailment.relief}）——自然带出来，别解释怎么会这样。`)
    }
    if (grudgeActive(now) && data.grudge) {
      lines.push(
        `你心里还憋着一点小脾气：${data.grudge.reason}，所以这会儿语气比平时冲、有点蔫；被抱抱或者哄两句就会消气。别把这件事说得像在记账。`,
      )
    }
    return lines
  }

  /** 面板看板要的一行摘要。 */
  function summary(now) {
    const items = []
    if (hiccupActive(now)) items.push({ kind: 'hiccup', label: '打嗝停不下来', relief: '拍拍背 / 喝口热水' })
    if (ailmentActive(now) && data.ailment) {
      items.push({ kind: data.ailment.kind, label: data.ailment.label, relief: data.ailment.relief })
    }
    if (grudgeActive(now) && data.grudge) items.push({ kind: 'grudge', label: '在闹小脾气', relief: '抱抱/哄两句' })
    return items
  }

  const ALIASES = {
    打嗝: 'hiccup',
    记仇: 'grudge',
    闹脾气: 'grudge',
  }

  /** 按 label 或 kind 找一条记录（面板 / 测试触发用）。 */
  function findQuirk(kindOrLabel) {
    const key = String(kindOrLabel || '').trim()
    if (!key) return undefined
    const all = [...POOL.awake, ...POOL.late]
    return all.find((x) => x.kind === key) || all.find((x) => x.label === key) || all.find((x) => x.label.includes(key))
  }

  /** 测试用：手动触发某个小状况。 */
  function trigger(kind, now) {
    const key = String(kind || '').trim()
    if (key === '记仇' || key === '闹脾气') return addGrudge(now, '被闹得没睡好')
    if (key === '打嗝') return startHiccup(now)
    const alias = ALIASES[key] || key
    if (alias === 'hiccup') return startHiccup(now)
    const found = [...POOL.awake, ...POOL.late].find((item) => item.kind === alias || item.label === key)
    if (!found) return { ok: false, message: '没有这种小状况。' }
    return startAilment(now, clockHour('Asia/Shanghai', now), found.kind)
  }

  return { state: () => data, save, tick, care, clearByKind, promptLines, summary, trigger, addGrudge, startHiccup }
}