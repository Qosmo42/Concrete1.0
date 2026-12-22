/**
 * raw.js —— 万能入口：调用任何**还没被封装**的能力
 *
 * 为什么需要：
 *   功能再多也不可能穷尽 —— 玩家会想「把这个箱子的东西全拿出来」「跟这个村民交易」
 *   「看看这个实体的 NBT」。与其每次等我去加一条命令，不如留一个受控的通用入口。
 *
 * 三条通道，按「安全 → 灵活」排序：
 *   bot    调 mineflayer 的公开 API：bot.<path>(...args) 或读 bot.<path>
 *   server 发任意服务端命令（等价 /cmd，但更明确是「不管封没封装」）
 *   eval   在一层白名单 + 黑名单下执行一小段表达式（最强，也最需要小心）
 *
 * 安全边界（故意做窄，但不假装绝对安全 —— 这是本机单人服、bot 本来就有 op）：
 *   · eval 拿不到 require / process / import / fs / child_process / globalThis
 *   · 禁止出现 __proto__ / constructor / prototype 这类原型污染写法
 *   · 执行有 10 秒超时，结果序列化有长度上限
 *   · 只读表达式（不含 = 赋值、不含 () 调用链之外的东西）会标成 readonly
 */

const FORBIDDEN = [
  'require', 'process', 'import(', 'import ', 'globalThis', 'global.',
  'child_process', 'fs.', "fs'", 'fs"', 'eval(', 'Function(', 'constructor',
  '__proto__', 'prototype', 'Reflect', 'Proxy', 'Symbol(', 'module', 'exports',
  'Buffer.', 'setInterval', 'setTimeout', 'while(', 'for(', 'with(',
]

/** 结果太大就截断，避免把上下文塞爆 */
const MAX_TEXT = 4000

function safeStringify(value, depth = 0) {
  if (value === null || value === undefined) return String(value)
  const t = typeof value
  if (t === 'string') return value.length > MAX_TEXT ? value.slice(0, MAX_TEXT) + '…' : value
  if (t === 'number' || t === 'boolean' || t === 'bigint') return String(value)
  if (t === 'function') return `[function ${value.name || 'anonymous'}]`
  if (t === 'symbol') return String(value)
  if (value instanceof Error) return `${value.name}: ${value.message}`

  try {
    // Vec3 这类坐标对象压成 (x,y,z)
    if (typeof value.x === 'number' && typeof value.y === 'number' && typeof value.z === 'number'
      && Object.keys(value).length <= 6) {
      return `(${value.x.toFixed(1)},${value.y.toFixed(1)},${value.z.toFixed(1)})`
    }
    if (Array.isArray(value)) {
      if (depth > 2) return `[Array(${value.length})]`
      const head = value.slice(0, 40).map((v) => safeStringify(v, depth + 1))
      return `[${head.join(', ')}${value.length > 40 ? `, …共${value.length}项` : ''}]`
    }
    if (typeof value === 'object') {
      if (depth > 2) return '{…}'
      const keys = Object.keys(value).slice(0, 30)
      const body = keys.map((k) => {
        let v
        try { v = value[k] } catch { return `${k}: <读不到>` }
        return `${k}: ${safeStringify(v, depth + 1)}`
      })
      const more = Object.keys(value).length > 30 ? `, …共${Object.keys(value).length}个字段` : ''
      return `{${body.join(', ')}${more}}`
    }
    return String(value)
  } catch (e) {
    return `<序列化失败：${e?.message ?? e}>`
  }
}

const clip = (s) => {
  const t = String(s ?? '')
  return t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) + `…（已截断，原文 ${t.length} 字）` : t
}

/**
 * 执行万能入口。
 * @param {object} bot
 * @param {{channel:string, target?:string, path?:string, args?:any[], code?:string, timeoutMs?:number}} req
 */
export async function runRaw(bot, req = {}) {
  const channel = String(req.channel ?? 'bot').toLowerCase()
  const timeoutMs = Math.max(1000, Math.min(15000, Number(req.timeoutMs) || 10000))

  // ── 通道 1：服务端命令（最直白：不管封装没封装，直接发） ──
  if (channel === 'server' || channel === 'cmd') {
    const cmd = String(req.command ?? req.code ?? req.path ?? '').trim().replace(/^\//, '')
    if (!cmd) return { ok: false, text: '失败：server 通道要给 command（不要带 /）' }
    if (cmd.length > 500) return { ok: false, text: '失败：命令太长（>500 字）' }
    bot.chat('/' + cmd)
    return {
      ok: true,
      readonly: false,
      text: `成功：已发送 /${cmd}\n（服务端不回显时无法确认是否真的生效；用感知命令核对结果。'
        + '\n没有 op 时服务端会静默拒绝——这是最容易误判成「成功」的地方。）`,
    }
  }

  // ── 通道 2：调用 mineflayer API ──
  if (channel === 'bot' || channel === 'api') {
    const path = String(req.path ?? req.method ?? '').trim()
    if (!path) return { ok: false, text: '失败：bot 通道要给 path，例如 "inventory.items" 或 "lookAt"' }
    const args = Array.isArray(req.args) ? req.args : (req.args === undefined ? [] : [req.args])

    // 解析 a.b.c，取到最后一个可调用/可读的值
    const parts = path.split('.').filter(Boolean)
    if (!parts.length) return { ok: false, text: '失败：path 是空的' }
    let owner = bot
    let cursor = bot
    for (let i = 0; i < parts.length; i++) {
      owner = cursor
      cursor = cursor?.[parts[i]]
      if (cursor === undefined) {
        return {
          ok: false,
          text: `失败：bot.${parts.slice(0, i + 1).join('.')} 不存在。用 raw 的 list 通道看看有哪些可用属性`,
        }
      }
    }

    // 是函数就调用（this 绑在它的父对象上）
    if (typeof cursor === 'function') {
      let result
      try {
        const bound = cursor.bind(owner)
        result = await Promise.race([
          Promise.resolve(bound(...args)),
          new Promise((_, rej) => setTimeout(() => rej(new Error(`超时（${timeoutMs}ms）`)), timeoutMs)),
        ])
      } catch (e) {
        return { ok: false, text: `失败：调用 bot.${path} 出错 —— ${e?.message ?? e}` }
      }
      return {
        ok: true,
        readonly: !/^(chat|set|drop|equip|look|attack|activate|place|dig|toss|consume|sleep|setControlStates?)$/.test(parts[parts.length - 1]),
        text: `成功：bot.${path}(…) → ${clip(safeStringify(result))}`,
      }
    }

    // 不是函数：当成读属性
    return {
      ok: true,
      readonly: true,
      text: `成功：bot.${path} = ${clip(safeStringify(cursor))}`,
    }
  }

  // ── 通道 3：列可用能力（帮你发现「还能调什么」） ──
  if (channel === 'list') {
    const target = String(req.target ?? 'bot')
    const obj = target === 'inventory' ? bot.inventory
      : target === 'entity' ? bot.entity
        : target === 'world' ? bot.world
          : target === 'registry' ? bot.registry
            : target === 'pathfinder' ? bot.pathfinder
              : bot
    if (!obj) return { ok: false, text: `失败：没有 ${target}` }
    const keys = Object.keys(obj).sort()
    const fns = keys.filter((k) => typeof obj[k] === 'function')
    const props = keys.filter((k) => typeof obj[k] !== 'function')
    return {
      ok: true,
      readonly: true,
      text: `成功：${target} 上有 ${keys.length} 项\n`
        + `方法（可调）：${fns.slice(0, 60).join(', ')}${fns.length > 60 ? ` …共${fns.length}` : ''}\n`
        + `属性（可读）：${props.slice(0, 60).join(', ')}${props.length > 60 ? ` …共${props.length}` : ''}`,
    }
  }

  // ── 通道 4：eval（最强，也最需要小心） ──
  if (channel === 'eval') {
    const code = String(req.code ?? '').trim()
    if (!code) return { ok: false, text: '失败：eval 通道要给 code' }
    if (code.length > 2000) return { ok: false, text: '失败：code 太长（>2000 字）' }
    for (const bad of FORBIDDEN) {
      if (code.includes(bad)) {
        return { ok: false, text: `失败：code 里不允许出现「${bad}」（可能逃逸出 bot 的沙箱范围）` }
      }
    }

    // bot / inv / pos / entities 等常用绑定，省得每次写 bot.xxx
    const scope = {
      bot,
      inv: bot.inventory,
      ent: bot.entity,
      world: bot.world,
      reg: bot.registry,
      pf: bot.pathfinder,
      players: bot.players,
      entities: bot.entities,
      Vec3: bot.entity?.position?.constructor,
      pos: () => bot.entity?.position,
    }
    const names = Object.keys(scope)
    const body = `"use strict"; return (${code});`
    let fn
    try {
      // eslint-disable-next-line no-new-func
      fn = new Function(...names, body)
    } catch (e) {
      return { ok: false, text: `失败：code 语法有问题 —— ${e?.message ?? e}` }
    }
    let result
    try {
      result = await Promise.race([
        Promise.resolve(fn(...names.map((n) => scope[n]))),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`超时（${timeoutMs}ms）`)), timeoutMs)),
      ])
    } catch (e) {
      return { ok: false, text: `失败：code 执行出错 —— ${e?.message ?? e}` }
    }
    // 粗略判断是不是「只读」：没有赋值、没有已知的副作用调用
    const readonly = !/[^=!<>]=[^=]/.test(code)
      && !/\b(chat|dig|attack|place|equip|toss|consume|activate|setControlState|setGoal)\s*\(/.test(code)
    return {
      ok: true,
      readonly,
      text: `成功：${clip(safeStringify(result))}`,
    }
  }

  return {
    ok: false,
    text: `失败：不认识的 channel「${channel}」。可用：bot / server / list / eval`,
  }
}

export function rawHelp() {
  return `## 万能入口 raw（调用任何还没被封装的能力）

四种用法：

1) 发任意服务端命令（不管有没有被 cmd 封装）
   {"channel":"server","command":"give DeepSeek diamond 64"}
   {"channel":"server","command":"summon zombie ~ ~ ~"}

2) 调 mineflayer 的任意公开 API
   {"channel":"bot","path":"inventory.items"}                         读背包
   {"channel":"bot","path":"players"}                                 在线玩家
   {"channel":"bot","path":"entity.position"}                         我的坐标
   {"channel":"bot","path":"lookAt","args":[{"x":0,"y":64,"z":0},true]}   看向某点
   {"channel":"bot","path":"setControlState","args":["sneak",true]}
   {"channel":"bot","path":"creative.setInventorySlot","args":[36,"diamond",64]}
   注意：args 是数组；不传=不带参数；传单值会自动包成 [值]。

3) 列出「还能调什么」
   {"channel":"list","target":"bot"}        bot 的所有方法/属性
   {"channel":"list","target":"inventory"}  背包对象
   也可以 target=entity / world / registry / pathfinder

4) 跑一小段表达式（最快，也最需要小心）
   {"channel":"eval","code":"inv.items().length"}
   {"channel":"eval","code":"entities && Object.values(entities).filter(e=>e.type==='mob').length"}
   可用绑定：bot / inv / ent / world / reg / pf / players / entities / Vec3 / pos()

   ⚠ code 的写法（踩坑最多，先看这三条）：
     · **不要写 return** —— code 被 new Function 包着执行，直接写表达式：
         {"code":"inv.items().length"}            ✅
         {"code":"return inv.items().length"}     ❌ 语法错误
     · 多步逻辑包成 IIFE：
         {"code":"(()=>{ const a=inv.items().length; return a+'/'+bot.health })()"}
     · 禁用词按 **code 原文做字面量匹配**（不是词法分析），出现在文本里就废：
         require process import( globalThis child_process fs. eval( Function(
         constructor __proto__ prototype Reflect Proxy Symbol( module exports
         Buffer. setInterval setTimeout while( for( with(
       两个真实踩过的坑：
         · 想读 requiresTable → 命中 'require'。改用 Object.keys 绕开：
             {"code":"(()=>{const k=Object.keys(r).find(x=>x.includes('table')); return r[k]})()"}
         · 想写 for 循环 → 用 map / forEach / reduce 代替。
   限制：code ≤2000 字、超时 10 秒、结果截断 4000 字、不支持 await。

边界（老实说）：
  · 这是本机单人服、bot 本来就有 op，raw 不是「防黑客」的沙箱，只是防止手滑和误用。
  · eval 禁掉了一批明显危险的标识符，但 JS 沙箱永远不可能绝对安全；
    真要玩坏的还是能玩，只是别让 AI 无意中把服务器或存档搞坏。
  · server 通道**拿不到回执**：没 op 时服务端静默拒绝，而我们只知道「发出去了」。
    所以发完要用 pos / inv / block_at 这类感知命令核对真实结果。`
}
