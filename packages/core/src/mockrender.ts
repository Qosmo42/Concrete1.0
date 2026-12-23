import { createHash } from 'node:crypto'
import type { MockModule } from '@fapi/shared'

/**
 * 运行时：把 mock body 中的占位符按 seed 确定性解析为具体值。
 * 同一 seed + 同一 JSON 路径 → 恒定输出；seed 变化（重新生成）或 random 策略 → 不同输出。
 * Vite 插件与本地服务共用本实现，保证「UI 所见即插件所拦」。
 */

const PLACEHOLDER_RE = /^\{\{\s*([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*)(?:\(([^)]*)\))?\s*\}\}$/

function rngFromSeed(seed: string, path: string): () => number {
  const h = createHash('sha256').update(`${seed}#${path}`).digest()
  const a = h.readUInt32LE(0)
  // mulberry32
  let t = a >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

const zhFamily = ['陈', '林', '周', '王', '李', '吴', '郑', '苏', '叶', '沈', '韩', '杨']
const zhGiven = ['晓桐', '一舟', '子墨', '语汐', '博文', '若彤', '泽宇', '梦琪', '思远', '雨薇', '建辉', '佳宁']
const cities = ['杭州', '上海', '深圳', '成都', '北京', '广州', '南京', '武汉', '西安', '苏州']
const wordsPool = ['alpha', 'beta', 'gamma', 'delta', 'omega', 'pulse', 'spark', 'orbit', 'nimbus', 'quartz', 'vertex', 'lumen']

function num(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min
}

function resolvePlaceholder(name: string, args: string[], rng: () => number): string | number | boolean {
  const n = (i: number, d: number) => {
    const v = Number.parseInt(args[i], 10)
    return Number.isFinite(v) ? v : d
  }
  switch (name) {
    case 'number.int':
      return num(rng, n(0, 1), n(1, 100000))
    case 'number.float':
      return Number((rng() * 1000).toFixed(2))
    case 'string.alpha': {
      const len = n(0, 8)
      const chars = 'abcdefghijklmnopqrstuvwxyz'
      let s = ''
      for (let i = 0; i < len; i++) s += chars[num(rng, 0, chars.length - 1)]
      return s
    }
    case 'string.words': {
      const count = n(0, 2)
      return Array.from({ length: count }, () => wordsPool[num(rng, 0, wordsPool.length - 1)]).join(' ')
    }
    case 'string.uuid': {
      let s = ''
      const hex = '0123456789abcdef'
      for (let i = 0; i < 32; i++) s += hex[num(rng, 0, 15)]
      return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`
    }
    case 'person.fullName':
      return zhFamily[num(rng, 0, zhFamily.length - 1)] + zhGiven[num(rng, 0, zhGiven.length - 1)]
    case 'person.firstName':
      return zhGiven[num(rng, 0, zhGiven.length - 1)]
    case 'location.city':
      return cities[num(rng, 0, cities.length - 1)]
    case 'internet.email': {
      const u = wordsPool[num(rng, 0, wordsPool.length - 1)]
      return `${u}${num(rng, 1, 9999)}@example.com`
    }
    case 'internet.url':
      return `https://${wordsPool[num(rng, 0, wordsPool.length - 1)]}.example.com/${wordsPool[num(rng, 0, wordsPool.length - 1)]}`
    case 'internet.ip':
      return `${num(rng, 1, 254)}.${num(rng, 0, 255)}.${num(rng, 0, 255)}.${num(rng, 1, 254)}`
    case 'date.iso': {
      // 固定基准时间 + seed 派生偏移：同 seed 恒定（跨天一致）
      const base = Date.UTC(2024, 0, 1)
      const drift = num(rng, 0, 365) * 86_400_000 + num(rng, 0, 86_399) * 1000
      return new Date(base + drift).toISOString()
    }
    case 'date.timestamp': {
      const base = Date.UTC(2024, 0, 1)
      return base - num(rng, 0, 30) * 86_400_000
    }
    case 'boolean':
      return rng() < 0.5

    default:
      return `{{${name}}}` // 未知占位符原样保留，用户可感知
  }
}

function walk(value: unknown, seed: string, path: string, random: boolean): unknown {
  if (typeof value === 'string') {
    const m = PLACEHOLDER_RE.exec(value)
    if (!m) return value
    const rng = random ? () => Math.random() : rngFromSeed(seed, path)
    return resolvePlaceholder(m[1], m[2] ? m[2].split(',').map((s) => s.trim()) : [], rng)
  }
  if (Array.isArray(value)) {
    return value.map((v, i) => walk(v, seed, `${path}[${i}]`, random))
  }
  if (value && typeof value === 'object') {
    const outObj: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      outObj[k] = walk(v, seed, `${path}.${k}`, random)
    }
    return outObj
  }
  return value
}

/** 渲染整个 mock 模块：状态、延迟、body 中的占位符全部就位 */
export function renderMock(mod: MockModule, opts?: { random?: boolean; seedOverride?: string }): {
  status: number
  delay: number
  body: unknown
} {
  const random = Boolean(opts?.random)
  const seed = opts?.seedOverride ?? mod.seed ?? 'random'
  const body = walk(mod.body, seed, 'body', random)
  return { status: mod.status ?? 200, delay: mod.delay ?? 0, body }
}
