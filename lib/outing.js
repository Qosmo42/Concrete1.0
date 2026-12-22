// outing.js —— 出门玩：家里蹲久了会闷，会自己想出去；出门会有见闻和事件。
//
// 和 quirks.js 一样单独一层：DSH 这边没有真实世界，所以「见闻」是从一个精心写的
// 地点池 + 事件池里抽的（按时段选地点），出门时长、回来带什么，都有据可查、存在
// outing.json 里，面板和工具都能看到。

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const EMPTY = () => ({
  version: 1,
  boredom: 32, // 0–100：家里蹲出来的闷
  lastTickAt: 0,
  outing: null, // { key, label, startedAt, endsAt, events: [], lastEventAt }
  lastOutingAt: 0,
  lastPlace: '',
  lastSummary: '',
  cooldownUntil: 0,
  history: [],
})

const PLACES = [
  {
    key: 'park',
    label: '公园',
    hours: [[6, 11], [15, 19]],
    events: [
      '看到一只橘猫在长椅上摊成一张饼',
      '有个大爷在教小孩抖空竹，嗡嗡响',
      '树被风吹得沙沙响，捡到一片形状很怪的叶子',
      '有人在拍婚纱照，裙摆被风掀起来又落下',
      '长椅上落了半袋没吃完的面包，几只麻雀在旁边打转',
    ],
  },
  {
    key: 'market',
    label: '菜市场',
    hours: [[6, 11], [16, 18]],
    events: [
      '卖鱼的阿姨嗓门特别大，一嗓子整条街都听见',
      '闻到刚出锅的炸丸子味，走不动道',
      '看见一筐红得发亮的西红柿',
      '有人为了两块钱的葱跟摊主磨了半天',
      '水产区的地是湿的，走得小心翼翼',
    ],
  },
  {
    key: 'breakfast',
    label: '街角早餐摊',
    hours: [[6, 10]],
    events: [
      '买了个刚出锅的鸡蛋灌饼，烫得在手里倒来倒去',
      '豆浆桶冒着白气，老板顺手多给了一勺糖',
      '看见小学生边吃包子边背课文',
      '摊子前的塑料凳只剩一个，刚好抢到',
    ],
  },
  {
    key: 'bookstore',
    label: '书店',
    hours: [[10, 21]],
    events: [
      '翻到一本封面很好看的旧书，扉页上有别人的笔记',
      '有人在角落里小声背书，嘴里念念有词',
      '空调很足，站着看完了二十多页',
      '店员在整理书架，纸页翻动的声音很好听',
    ],
  },
  {
    key: 'cafe',
    label: '咖啡馆',
    hours: [[9, 22]],
    events: [
      '点了杯热拿铁，拉花是只歪歪扭扭的猫',
      '旁边有人敲键盘敲得飞快，像在吵架',
      '闻到很浓的咖啡豆味，混着一点烤面包的香',
      '靠窗的位置空出来一个，正好坐下',
    ],
  },
  {
    key: 'mall',
    label: '商场',
    hours: [[10, 22]],
    events: [
      '在试衣间试了条不太合身的裙子，出来照镜子的样子有点好笑',
      '娃娃机里躺着一只丑萌的玩偶，爪子夹两次都滑掉了',
      '扶梯上有个小孩在一级一级地数台阶',
      '顶楼的玻璃天窗漏下阳光，地砖上一块一块亮',
    ],
  },
  {
    key: 'river',
    label: '江边',
    hours: [[16, 21]],
    events: [
      '江风有点凉，把头发吹得乱飞',
      '有人在放风筝，线拉得很高，看不清形状',
      '一小队人在跳广场舞，节奏很魔性',
      '看船慢慢开过去，水面被划开又合上',
      '栏杆边有人在喂鸽子，撒了一把米就围过来',
    ],
  },
  {
    key: 'nightmarket',
    label: '夜市',
    hours: [[18, 24], [0, 1]],
    events: [
      '一份烤肠加辣，油滴在纸上洇开一小片',
      '有摊子在卖会发光的气球，一簇一簇飘着',
      '同时闻到炒酸奶和铁板鱿鱼的味，两个都想吃',
      '人挤人，被推着往前走，倒也不烦',
      '看到有人蹲在路边打气球，赢了只小挂件',
    ],
  },
  {
    key: 'convenience',
    label: '便利店',
    hours: [[0, 24]],
    events: [
      '买了瓶热奶茶，捂手正好',
      '店员在补关东煮，热气腾腾地往上冒',
      '站在冰柜前看了半天雪糕，最后还是没买',
      '收银台旁边摆着的新品饮料，包装挺好看',
    ],
  },
  {
    key: 'snackstreet',
    label: '小吃街',
    hours: [[11, 14], [17, 23]],
    events: [
      '排了十分钟队买臭豆腐，外脆里嫩',
      '手里捏着一串糖油果子，黏黏的',
      '一路都是烟火气，走着走着就饿了',
      '有摊主边翻串边跟人聊天，火苗舔着签子',
    ],
  },
  {
    key: 'cinema',
    label: '电影院',
    hours: [[10, 23]],
    events: [
      '买了个爆米花，甜咸混着吃',
      '看预告看得眼睛发亮，又有点想哭',
      '散场时人挤人，差点把帽子挤掉',
      '隔壁座的人一直在小声解说，忍不住想笑',
    ],
  },
{
    key: 'supermarket',
    label: '超市',
    hours: [[9, 22]],
    events: [
      '推车轮子有点歪，一路上往左偏',
      '试吃台的阿姨热情地塞了一小块香肠',
      '冷柜前站了半天，冰气冒到小腿上',
      '结账队伍里前面的人在慢慢数硬币',
      '货架最上层那盒饼干踮脚也够不到',
    ],
  },
  {
    key: 'library',
    label: '图书馆',
    hours: [[9, 20]],
    events: [
      '翻书的声音特别轻，整层楼安静得能听见空调',
      '对面的人写字沙沙响，一直没抬头',
      '找到一本旧版的诗集，纸张发黄',
      '靠窗的座位有阳光，晒得有点困',
      '有人把书放回错架位，管理员在慢慢整理',
    ],
  },
  {
    key: 'bakery',
    label: '面包店',
    hours: [[8, 20]],
    events: [
      '刚出炉的黄油香一下子涌出来',
      '夹面包的木夹子有点滑，夹了两次',
      '店员在给新上市的蛋糕插小标签',
      '玻璃柜里最后一个可颂被前面的人拿走了',
    ],
  },
  {
    key: 'fishmarket',
    label: '水产市场',
    hours: [[5, 11]],
    events: [
      '地上永远湿漉漉的，得踮着脚走',
      '一筐活虾在盆里弹，水花溅到裤脚',
      '卖贝类的摊主正拿小刀撬开一个',
      '闻到很浓的海腥味，混着冰块的味道',
    ],
  },
  {
    key: 'temple',
    label: '寺庙',
    hours: [[7, 17]],
    events: [
      '香火的味道很淡，飘在廊下',
      '有人在慢慢绕塔，脚步很轻',
      '院里的古树枝干粗得要好几个人抱',
      '石阶被踩得发亮，边缘磨圆了',
    ],
  },
  {
    key: 'hardware',
    label: '五金店',
    hours: [[8, 19]],
    events: [
      '一墙的螺丝钉按大小排得整整齐齐',
      '老板正在给一把旧锁配钥匙，火花一点点',
      '闻到一点机油味，混着纸箱的味道',
      '货架最下面一排全是各种颜色的胶带',
    ],
  },
  {
    key: 'stationery',
    label: '文具店',
    hours: [[9, 20]],
    events: [
      '试了好几支笔，在试写纸上画了一堆圈',
      '一整排橡皮按颜色渐变得排开',
      '看见一本封面很好看的笔记本，摸了半天',
      '小学生围在贴纸架前挑得很认真',
    ],
  },
  {
    key: 'busstop',
    label: '公交站',
    hours: [[6, 23]],
    events: [
      '站牌上的线路图被太阳晒得发白',
      '等车的人都在低头看手机，只有车来时才抬头',
      '一辆公交开过去没停，风把头发吹乱了',
      '长椅上落了一小片树叶',
    ],
  },
  {
    key: 'stadium',
    label: '操场',
    hours: [[6, 9], [17, 21]],
    events: [
      '跑步的人一圈一圈过，脚步声有节奏',
      '有人在角落练投篮，球砸在框上弹得很远',
      '草坪刚浇过水，空气里一股湿泥味',
      '看台上坐着两个人，什么也没做，就看',
    ],
  },
]

const ANYWHERE = [
  '路边有人在发传单，顺手接了一张',
  '听到一首很上头的歌，从店里飘出来',
  '一只小狗跑过来蹭了蹭腿，尾巴摇得飞快',
  '路牙子上有只麻雀，人一走近就扑棱飞走',
]

const clockHour = (timeZone, now) => {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hour12: false }).format(new Date(now)))
  } catch {
    return new Date(now).getHours()
  }
}

const shuffle = (list) => {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

const inHours = (hour, ranges) =>
  ranges.some(([from, to]) => (from < to ? hour >= from && hour < to : hour >= from || hour < to))

export function createOuting(file, { timeZone = () => 'Asia/Shanghai' } = {}) {
  let data = EMPTY()

  const read = () => {
    try {
      const value = JSON.parse(readFileSync(file, 'utf8'))
      if (value === null || typeof value !== 'object') return EMPTY()
      return { ...EMPTY(), ...value, history: Array.isArray(value.history) ? value.history : [] }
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

  const active = (now = Date.now()) => data.outing !== null && now < data.outing.endsAt
  const boredom = () => Math.round(data.boredom)

  function pickPlace(now, hour) {
    const candidates = PLACES.filter((place) => inHours(hour, place.hours) && place.key !== data.lastPlace)
    const pool = candidates.length ? candidates : PLACES.filter((place) => inHours(hour, place.hours))
    return pool[Math.floor(Math.random() * pool.length)] || PLACES[0]
  }

  const findPlace = (text) => {
    const want = String(text || '').trim()
    if (!want) return undefined
    // 精确同名（label / key）
    const exact = PLACES.find((place) => place.label === want || place.key === want)
    if (exact) return exact
    // 输入是预设名的前缀才算命中：「咖啡」→「咖啡馆」。
    // 反过来（「旧书店二楼」包含「书店」）不算 —— 那是另一件事，当地名处理。
    return PLACES.find((place) => place.label.startsWith(want))
  }

  /** 出门：自己想去、或主人让去。 */
  function go({ now = Date.now(), mode = 'awake', place, durationMin } = {}) {
    if (data.outing !== null) {
      return { ok: false, message: `已经在外面了（${data.outing.label}），再逛一会儿吧。` }
    }
    if (mode !== 'awake') return { ok: false, message: '这会儿正在暂离或睡觉，出不去。' }
    const hour = clockHour(timeZone(), now)
    const want = String(place || '').trim().slice(0, 20)

    // 没给地名 → 按时间挑一个；给了但池子里没有 → 当成自定义地点。
    // 自定义地点不带预设见闻（events 空），回来时的所见所闻全部由模型现编。
    let chosen
    if (want === '') {
      chosen = pickPlace(now, hour)
    } else {
      const known = findPlace(want)
      chosen = known || {
        key: 'custom-' + want,
        label: want,
        hours: [],
        custom: true,
        events: [],
      }
    }
    const minutes = Math.min(180, Math.max(20, Math.round(Number(durationMin) || 35 + Math.random() * 55)))
    // 自定义地点：一条预设见闻都不抽，全部留给模型现编。
    const first = chosen.custom === true ? '' : shuffle([...chosen.events, ...ANYWHERE])[0]
    data.outing = {
      key: chosen.key,
      label: chosen.label,
      startedAt: now,
      endsAt: now + minutes * 60_000,
      events: first ? [first] : [],
      lastEventAt: now,
    }
    data.lastPlace = chosen.key
    data.lastOutingAt = now
    data.boredom = Math.max(0, data.boredom - 18)
    save()
    return {
      ok: true,
      message: `出门了：去${chosen.label}，大约 ${minutes} 分钟后回来。`,
      place: chosen.label,
      durationMin: minutes,
      firstEvent: first || '',
      custom: chosen.custom === true,
    }
  }

  function finish(now, { early = false } = {}) {
    const trip = data.outing
    if (trip === null) return { ok: false, message: '现在没在外面。' }
    const isCustom = String(trip.key || '').startsWith('custom-')
    const extra = isCustom
      ? []
      : shuffle([...PLACES.find((place) => place.key === trip.key)?.events || [], ...ANYWHERE])
          .filter((item) => !trip.events.includes(item))
          .slice(0, 2)
    const events = [...trip.events, ...extra].slice(0, 5)
    // 自定义地点没有预设内容，summary 只留地名，具体见闻由上层问模型
    const summary = isCustom
      ? `去了${trip.label}。`
      : `去了${trip.label}：${events.join('；')}。`
    data.lastSummary = summary
    data.history = [{ at: now, place: trip.label, summary }, ...data.history].slice(0, 20)
    data.outing = null
    data.lastOutingAt = now
    data.cooldownUntil = now + 25 * 60_000
    data.boredom = Math.max(0, data.boredom - 58)
    save()
    return { ok: true, message: summary, place: trip.label, early, events }
  }

  /** 心跳：算闷不闷、出门逛到哪、该不该回来/该不该自己出门。 */
  function tick({ now = Date.now(), mode = 'awake', chatting = false, autoOuting = true } = {}) {
    const actions = []
    const fresh = !data.lastTickAt
    const hours = fresh ? 0 : Math.min(6, Math.max(0, (now - data.lastTickAt) / 3_600_000))
    data.lastTickAt = now

    if (data.outing !== null) {
      // 出门中：闷往下掉；隔一阵子攒一条见闻
      data.boredom = Math.max(0, data.boredom - hours * 3.5)
      if (now - data.outing.lastEventAt > 12 * 60_000) {
        const pool = shuffle([...PLACES.find((place) => place.key === data.outing.key)?.events || [], ...ANYWHERE])
        const fresh = pool.find((item) => !data.outing.events.includes(item))
        if (fresh) data.outing.events.push(fresh)
        data.outing.lastEventAt = now
        if (data.outing.events.length > 6) data.outing.events.shift()
      }
      if (now >= data.outing.endsAt) {
        const result = finish(now)
        actions.push({ type: 'outing-end', place: result.place, summary: result.message })
      } else {
        save()
      }
      return actions
    }

    if (mode === 'awake') {
      data.boredom = Math.min(100, data.boredom + hours * (chatting ? 0.8 : 2.6))
    }

    // 自己跑出去：家里蹲久了、白天、没人聊、刚出过门够久
    const hour = clockHour(timeZone(), now)
    if (
      autoOuting &&
      mode === 'awake' &&
      !chatting &&
      data.boredom >= 75 &&
      now > data.cooldownUntil &&
      now - data.lastOutingAt > 4 * 3_600_000 &&
      hour >= 8 &&
      hour < 22.5
    ) {
      const started = go({ now, mode })
      if (started.ok) actions.push({ type: 'outing-start', auto: true, place: started.place, message: started.message })
      return actions
    }

    save()
    return actions
  }

  /** 注入给模型的几行：闷不闷 / 在外面 / 刚回来。 */
  function promptLines({ now = Date.now() } = {}) {
    const lines = []
    if (data.outing !== null) {
      const minutes = Math.max(1, Math.round((now - data.outing.startedAt) / 60_000))
      const recent = data.outing.events.slice(-2).join('；')
      lines.push(
        `你现在在外面逛：${data.outing.label}（出来 ${minutes} 分钟了）。${recent ? `刚看到的：${recent}。` : ''}` +
          '说话可以自然带一点外面的见闻（看到的、闻到的、手里拿着的），别写成长篇游记，也别说「我在外面所以不方便」这种话。',
      )
    } else if (data.boredom >= 80) {
      lines.push('你在家蹲得太久了，闷得发慌、有点烦躁，特别想出门走走；对方要是让你出去（或你自己实在忍不住），就调用 real_life_outing(action="go")。')
    } else if (data.boredom >= 62) {
      lines.push('你有点闷，坐不太住，时不时想出去转一圈。')
    }
    if (data.outing === null && data.lastSummary && now - data.lastOutingAt < 2 * 3_600_000) {
      lines.push(`你刚出门回来：${data.lastSummary}`)
    }
    return lines
  }

  function status(now = Date.now()) {
    if (data.outing !== null) {
      const remain = Math.max(1, Math.ceil((data.outing.endsAt - now) / 60_000))
      return { outside: true, place: data.outing.label, remainMin: remain, events: [...data.outing.events] }
    }
    return { outside: false, boredom: boredom(), lastSummary: data.lastSummary, lastOutingAt: data.lastOutingAt }
  }

  function summary(now = Date.now()) {
    if (data.outing !== null) {
      return { outside: true, place: data.outing.label, remainMin: Math.max(1, Math.ceil((data.outing.endsAt - now) / 60_000)), boredom: boredom() }
    }
    return { outside: false, boredom: boredom() }
  }

  /** 测试/面板用：出门、回家、手动加闷。 */
  function trigger(kind, now = Date.now(), mode = 'awake', place = '') {
    const key = String(kind || '').trim()
    if (key === '出门') return go({ now, mode, place })
    if (key === '回家') return finish(now, { early: true })
    if (key === '闷') {
      data.boredom = Math.min(100, data.boredom + 40)
      save()
      return { ok: true, message: `闷值加到 ${boredom()}/100。` }
    }
    return { ok: false, message: '不认识的出门指令。' }
  }

  return { state: () => data, save, tick, promptLines, status, summary, go, back: (now) => finish(now, { early: true }), trigger, active, boredom }
}