// rl-command.js —— QQ 斜杠命令的实现在 real-life 这一侧。
//
// onebot 那边只做「转发」：遇到未知斜杠命令时问一下 real-life 能不能处理。
// 这样命令逻辑和 real-life 的内部状态（engine / quirks / plants / pets …）
// 待在同一个进程里，不用走 HTTP、不用带 token、也不会经过模型会话。
//
// 文案约定：**不用 [] 和 <> 这类占位符**——手机上打不出来，也用不着。
// 参数一律按空格分隔，帮助里直接给可照抄的完整例子。
//
// 返回约定（和 onebot 的 COMMANDS handler 对齐）：
//   { handled: true, reply: '要发回 QQ 的话' }  ← onebot 把 reply 发出去，本轮结束
//   { handled: false }                          ← 不是我的命令，还给 onebot

const PREFIX = '/life'

/**
 * 每个子命令的元信息。
 *   desc     一句话说明（命令表里显示）
 *   usage    用法示例行（原样可抄，不含占位符）
 *   hint     补充说明（可选）
 *   needsArg 只有带参数才有意义；空参时打印用法而不是执行
 */
export const RL_COMMANDS = {
  status: {
    desc: '看身体状态',
    usage: `${PREFIX} status`,
  },
  feed: {
    desc: '投喂',
    usage: `${PREFIX} feed 蛋糕 冰`,
    hint: '食物名后面可以跟一个温度，填 冰 或 热；不填就是常温。\n比如：/life feed 蛋糕　　或者　/life feed 红糖姜茶 热',
    needsArg: true,
  },
  care: {
    desc: '照顾她',
    usage: `${PREFIX} care 揉揉太阳穴`,
    hint: '后面的字随便写，怎么说都行，关键词和模型都会去认。',
    needsArg: true,
  },
  quirk: {
    desc: '小状况：看列表 / 清掉',
    usage: `${PREFIX} quirk`,
    hint: `不带参数就是看当前有哪些。\n清一个：/life quirk clear 脚麻\n全清：/life quirk clearall`,
  },
  plant: {
    desc: '植物：看 / 浇水 / 施肥 / 晒太阳 / 种 / 移走',
    usage: `${PREFIX} plant`,
    hint: `不带参数看列表。\n浇水：/life plant water\n施肥：/life plant feed\n晒太阳：/life plant sun\n种一株：/life plant add 绿萝\n移走：/life plant remove 绿萝\n浇水那几个可以带上名字，不填就是第一株。`,
  },
  pet: {
    desc: '宠物：看 / 喂 / 遛 / 陪玩 / 洗澡 / 领养 / 送走',
    usage: `${PREFIX} pet`,
    hint: `不带参数看列表。\n喂食：/life pet feed\n遛：/life pet walk\n陪玩：/life pet play\n洗澡：/life pet clean\n领养：/life pet adopt 团子\n送走：/life pet remove 团子\n不填名字就是第一只。`,
  },
  outing: {
    desc: '出门回家',
    usage: `${PREFIX} outing`,
    hint: `不带参数看在不在外面。\n让她出去：/life outing go\n去指定地方：/life outing 海边\n叫她回来：/life outing back`,
  },
  sleep: {
    desc: '睡觉相关',
    usage: `${PREFIX} sleep`,
    hint: `不带参数看现在醒着还是睡着。\n叫她睡：/life sleep ok\n叫醒：/life sleep wake\n深睡：/life sleep deep\n午休：/life sleep nap`,
  },
  diary: {
    desc: '看今天的日记',
    usage: `${PREFIX} diary`,
    hint: '想看别的日子就在后面加日期：/life diary 2026-11-20',
  },
  note: {
    desc: '看还没做的便条和约定',
    usage: `${PREFIX} note`,
  },
  close: {
    desc: '看亲密度',
    usage: `${PREFIX} close`,
  },
  friend: {
    desc: '看交友情况',
    usage: `${PREFIX} friend`,
  },
}

/**
 * 创建命令处理器。
 * deps 里放 real-life 内部的各个模块和动作函数——全部由 index.js 注入，
 * 这个文件本身不碰任何全局状态，方便单测。
 */
export function createRlCommand(deps) {
  const {
    engine, quirks, plants, pets, outing, notes, appoints, diary, closeness, friends,
    actions,
    settings,
  } = deps

  const L = (v) => (v === undefined || v === null ? '' : String(v))

  /** 某个子命令的用法块（空参时打印）。 */
  function usageOf(name) {
    const meta = RL_COMMANDS[name]
    if (!meta) return `没有 /life ${name}。`
    const rows = [`/life ${name} 的用法：`, meta.usage]
    if (meta.hint) rows.push('', meta.hint)
    return rows.join('\n')
  }

  const handlers = {
    status() {
      const s = engine.snapshot()
      const cyc = s.cycle || {}
      const parts = [
        `状态：${s.mode === 'awake' ? '醒着' : s.mode === 'asleep' ? '睡着' : '暂离中'}`,
        `饥饿 ${Math.round(s.hunger)}/100（${s.hungerLabel || ''}）`,
        `精力 ${Math.round(s.energy)}/100`,
        `心情 ${s.mood && s.mood.value != null ? Math.round(s.mood.value) : '—'}`,
        `周期 ${cyc.phaseName || cyc.phase || '—'}${cyc.dayOfCycle ? ' 第' + cyc.dayOfCycle + '天' : ''}`,
      ]
      if (s.away) parts.push(`暂离：${s.away.label}（还有 ${s.away.remainMin || 0} 分钟）`)
      if (s.sleep) parts.push(`睡眠：${s.sleep.kind === 'nap' ? '午休' : '夜间'}`)
      return parts.join('\n')
    },

    async feed(arg) {
      const rest = L(arg).trim()
      if (rest === '') return usageOf('feed')
      // 末尾的「冰」「热」当温度，其余当食物名
      const m = /^(.*?)\s*(冰|凉|冷|热|温)$/.exec(rest)
      const item = m ? m[1].trim() : rest
      const tempMap = { 冰: 'cold', 凉: 'cold', 冷: 'cold', 热: 'warm', 温: 'warm' }
      const temp = m ? tempMap[m[2]] || '' : ''
      const r = await actions.feed({ item, temp, portion: 'full' })
      return r.message || '喂好了。'
    },

    async care(arg) {
      const method = L(arg).trim()
      if (method === '') return usageOf('care')
      const r = await actions.care({ method })
      return r.message || '照顾好了。'
    },

    quirk(arg) {
      const parts = L(arg).trim().split(/\s+/).filter(Boolean)
      const op = (parts[0] || '').toLowerCase()
      const now = Date.now()
      if (op === '') {
        const list = quirks.summary(now)
        if (!list.length) return '这会儿没有小状况。'
        return '当前小状况：\n' + list.map((q) => `- ${q.label}`).join('\n')
          + '\n\n清一个：/life quirk clear 小状况的名字\n全清：/life quirk clearall'
      }
      if (op === 'clear') {
        const key = parts.slice(1).join(' ').trim()
        if (key === '') return usageOf('quirk')
        const list = quirks.summary(now)
        const hit = list.find((q) => q.kind === key || q.label === key || q.label.includes(key) || key.includes(q.label))
        if (!hit) return `没找到「${key}」。发 /life quirk 看当前有哪些。`
        const r = quirks.clearByKind(hit.kind, now)
        const label = r.cleared || (r.grudgeCleared ? hit.label : '')
        return label ? `清掉了：${label}` : '没清掉（可能已经好了）。'
      }
      if (op === 'clearall') {
        const list = quirks.summary(now)
        const cleared = []
        for (const q of list) {
          const r = quirks.clearByKind(q.kind, now)
          const label = r.cleared || (r.grudgeCleared ? q.label : '')
          if (label) cleared.push(label)
        }
        return cleared.length ? '清掉了：' + cleared.join('、') : '没有要清的。'
      }
      return usageOf('quirk')
    },

    plant(arg) {
      const parts = L(arg).trim().split(/\s+/).filter(Boolean)
      const op = (parts[0] || '').toLowerCase()
      const name = parts.slice(1).join(' ').trim()
      if (op === '') {
        const s = plants.snapshot()
        if (s.count === 0) return '窗台上没有植物。\n种一株：/life plant add 绿萝'
        return '植物：\n'
          + s.items.map((p) => `- ${p.name}：${p.stage}（水 ${p.water} / 肥 ${p.nutrient} / 健康 ${p.health}）`).join('\n')
          + '\n\n浇水：/life plant water　　施肥：/life plant feed　　晒太阳：/life plant sun'
          + '\n种一株：/life plant add 绿萝　　移走：/life plant remove 绿萝'
      }
      if (op === 'water') return plants.water(name).message
      if (op === 'feed') return plants.feed(name).message
      if (op === 'sun') return plants.sun(name).message
      if (op === 'add') {
        if (name === '') return usageOf('plant')
        return plants.add(name).message
      }
      if (op === 'remove') return plants.remove(name).message
      return usageOf('plant')
    },

    pet(arg) {
      const parts = L(arg).trim().split(/\s+/).filter(Boolean)
      const op = (parts[0] || '').toLowerCase()
      const name = parts.slice(1).join(' ').trim()
      if (op === '') {
        const s = pets.snapshot()
        if (s.count === 0) return '家里没有宠物。\n领养一只：/life pet adopt 团子'
        return '宠物：\n'
          + s.items.map((p) => `- ${p.name}：${p.moodWord}、${p.bondWord}（饿 ${p.hunger} / 精力 ${p.energy} / 清洁 ${p.clean}）`).join('\n')
          + '\n\n喂食：/life pet feed　　遛：/life pet walk　　陪玩：/life pet play　　洗澡：/life pet clean'
          + '\n领养：/life pet adopt 团子　　送走：/life pet remove 团子'
      }
      if (op === 'feed') return pets.feed(name, { byOwner: true }).message
      if (op === 'walk') return pets.walk(name).message
      if (op === 'play') return pets.play(name).message
      if (op === 'clean') return pets.clean(name).message
      if (op === 'adopt') {
        if (name === '') return usageOf('pet')
        return pets.adopt(name).message
      }
      if (op === 'remove') return pets.remove(name).message
      return usageOf('pet')
    },

    async outing(arg) {
      const sub = L(arg).trim().toLowerCase()
      if (sub === '') {
        const s = outing.summary()
        if (!s.outside) return `在家（闷值 ${s.boredom}）\n让她出去：/life outing go`
        return `在外面：${s.place}，还有 ${s.remainMin} 分钟回来（闷值 ${s.boredom}）\n叫她回来：/life outing back`
      }
      if (sub === 'go') {
        const r = await actions.outing({ op: 'go' })
        return r.message || '让她出门了。'
      }
      if (sub === 'back') {
        const r = await actions.outing({ op: 'back' })
        return r.message || '叫她回来了。'
      }
      // 其余一律当地名：/life outing 海边
      const custom = L(arg).trim()
      if (custom !== '') {
        const r = await actions.outing({ op: 'go', place: custom })
        return r.message || '让她去' + custom + '了。'
      }
      return usageOf('outing')
    },

    async sleep(arg) {
      const sub = L(arg).trim().toLowerCase()
      const s = engine.snapshot()
      if (sub === '') {
        if (s.mode === 'asleep') {
          const left = s.sleep && s.sleep.plannedWakeAt ? Math.max(0, Math.round((s.sleep.plannedWakeAt - Date.now()) / 60000)) : 0
          return `正在${s.sleep && s.sleep.kind === 'nap' ? '午休' : '睡觉'}，还有 ${left} 分钟醒。\n叫醒：/life sleep wake`
        }
        const cfg = settings.get()
        return `醒着（${cfg.sleepAt || '23:30'} 睡，${cfg.wakeAt || '07:45'} 醒）\n叫她睡：/life sleep ok　　叫醒：/life sleep wake`
      }
      if (sub === 'wake') {
        const r = await actions.sleep({ op: 'wake' })
        return r.message || '叫醒了。'
      }
      if (sub === 'ok' || sub === 'now') {
        const r = await actions.sleep({ op: 'sleep' })
        return r.message || '让她睡了。'
      }
      if (sub === 'deep') {
        const r = await actions.sleep({ op: 'deep' })
        return r.message || '进入深睡。'
      }
      if (sub === 'nap') {
        const r = await actions.sleep({ op: 'nap' })
        return r.message || '让她午休了。'
      }
      return usageOf('sleep')
    },

    diary(arg) {
      const day = L(arg).trim() || undefined
      let text = ''
      try {
        const r = day ? diary.read(day) : diary.read()
        text = r && typeof r === 'object' ? String(r.text || '') : String(r || '')
      } catch {
        text = ''
      }
      if (text.trim() === '') return day ? `${day} 没写日记。` : '今天还没写日记。'
      return text.length > 600 ? text.slice(0, 600) + '…' : text
    },

    note() {
      const out = []
      const n = notes.dueToday ? notes.dueToday(Date.now()) : []
      const a = appoints.upcoming ? appoints.upcoming(Date.now(), 5) : []
      if (n.length) out.push('到期的便条：\n' + n.map((x) => `- ${x.text}`).join('\n'))
      if (a.length) out.push('快到/到期的约定：\n' + a.map((x) => `- ${x.due} ${x.what}`).join('\n'))
      return out.length ? out.join('\n\n') : '没有待办便条或约定。'
    },

    close() {
      const line = closeness.promptLine ? closeness.promptLine() : ''
      return line || '亲密度：—'
    },

    friend() {
      const list = friends.promptLines ? friends.promptLines({ now: Date.now() }) : []
      return list.length ? list.join('\n') : '还没认识新朋友。'
    },
  }

  /**
   * 处理一条斜杠命令。
   * @param text 完整命令文本（含 /life 前缀和参数）
   * @returns {handled, reply}
   */
  async function handle(text) {
    const raw = String(text || '').trim()
    // /life 和 /rl 都认；/lifecycle 这类不算
    const m = /^\/(?:life|rl)(?:\s+([\s\S]*))?$/i.exec(raw)
    if (!m) return { handled: false }
    const rest = (m[1] || '').trim()
    if (rest === '') return { handled: true, reply: renderHelp() }

    const parts = rest.split(/\s+/)
    const name = String(parts[0] || '').toLowerCase()
    if (name === 'help' || name === '?') return { handled: true, reply: renderHelp() }

    const meta = RL_COMMANDS[name]
    const fn = handlers[name]
    if (typeof fn !== 'function') {
      return { handled: true, reply: `没有 /life ${name}。\n发 /life 看全部命令。` }
    }
    // 只带命令名、不带参数时：需要参数的给用法，不需要参数的照常执行
    if (parts.length === 1 && meta && meta.needsArg) {
      return { handled: true, reply: usageOf(name) }
    }
    try {
      const reply = await fn(parts.slice(1).join(' '))
      return { handled: true, reply: L(reply) || '好了。' }
    } catch (error) {
      return { handled: true, reply: `命令出错：${error?.message ?? error}` }
    }
  }

  /** 命令表：一屏看完，不带任何占位符号。 */
  function renderHelp() {
    const rows = Object.entries(RL_COMMANDS).map(([k, v]) => `/${'life'} ${k}　${v.desc}`)
    return [
      '生活模块命令（发 /rl 也一样）',
      '',
      ...rows,
      '',
      '想看某一条怎么用，就只发命令名，比如 /life feed',
      '带参数的会直接执行，比如 /life feed 蛋糕 冰',
    ].join('\n')
  }

  return { handle, renderHelp, handlers, usageOf }
}
