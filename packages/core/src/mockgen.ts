import type { NamedTypeDef, TypeIR } from '@fapi/shared'

/** 生成期：TypeIR → 含占位符的 mock body（占位符在运行时由 mockrender 按 seed 确定性解析） */

export interface MockBodyCtx {
  namedTypes: Map<string, NamedTypeDef>
  maxArrayLength: number
}

/** 占位符词汇表（与 mockrender 的生成器一一对应） */
const PLACEHOLDERS = {
  int: '{{number.int}}',
  float: '{{number.float}}',
  words: '{{string.words}}',
  alpha8: '{{string.alpha(8)}}',
  uuid: '{{string.uuid}}',
  email: '{{internet.email}}',
  url: '{{internet.url}}',
  ip: '{{internet.ip}}',
  iso: '{{date.iso}}',
  fullName: '{{person.fullName}}',
  city: '{{location.city}}',
} as const

export function mockBodyOfType(t: TypeIR, ctx: MockBodyCtx, depth = 0, stack: Set<string> = new Set(), hint = ''): unknown {
  switch (t.kind) {
    case 'primitive': {
      if (t.enum?.length) return t.enum[0]
      if (t.name === 'boolean') return true
      if (t.name === 'number') return t.format === 'float' || t.format === 'double' ? PLACEHOLDERS.float : PLACEHOLDERS.int
      // string：按 format 细分
      switch (t.format) {
        case 'email':
          return PLACEHOLDERS.email
        case 'uri':
        case 'url':
          return PLACEHOLDERS.url
        case 'uuid':
          return PLACEHOLDERS.uuid
        case 'date-time':
        case 'date':
          return PLACEHOLDERS.iso
        case 'ipv4':
        case 'ipv6':
          return PLACEHOLDERS.ip
        default:
          break
      }
      if (t.pattern) return PLACEHOLDERS.alpha8
      // 常见属性名语义映射
      const h = hint.toLowerCase()
      if (/(^|_)name$|nickname|^title$/.test(h)) return PLACEHOLDERS.fullName
      if (/city$|^city$/.test(h)) return PLACEHOLDERS.city
      return PLACEHOLDERS.words
    }
    case 'ref': {
      // 循环或过深：降级 null
      if (stack.has(t.name) || depth > 6) return null
      const def = ctx.namedTypes.get(t.name)
      if (!def) return null
      const next = new Set(stack)
      next.add(t.name)
      return mockBodyOfType(def.type, ctx, depth + 1, next)
    }
    case 'unknown':
      return null
    case 'union':
      return mockBodyOfType(t.options[0], ctx, depth, stack, hint)
    case 'intersection':
      return null
    case 'record':
      return { key: mockBodyOfType(t.value, ctx, depth, stack) }
    case 'array': {
      const max = Math.max(1, Math.min(ctx.maxArrayLength, t.maxItems ?? ctx.maxArrayLength))
      const min = Math.max(1, Math.min(t.minItems ?? max, max))
      const out: unknown[] = []
      for (let i = 0; i < Math.max(min, Math.min(2, max)); i++) {
        out.push(mockBodyOfType(t.item, ctx, depth, stack, hint))
      }
      return out
    }
    case 'object': {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(t.properties)) {
        out[k] = mockBodyOfType(v, ctx, depth, stack, k)
      }
      return out
    }
  }
}
