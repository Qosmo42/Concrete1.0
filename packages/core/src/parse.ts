import SwaggerParser from '@apidevtools/swagger-parser'
import {
  deriveOperationId,
  toPascalCase,
  toSafeIdentifier,
  isTsIdentifier,
  HTTP_METHODS,
  type BodyIR,
  type EndpointIR,
  type HttpMethod,
  type NamedTypeDef,
  type ParamIR,
  type ParseResult,
  type ResponseIR,
  type TypeIR,
} from '@fapi/shared'
import { FApiError } from './errors.js'

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyDoc = Record<string, any>

interface Ctx {
  doc: AnyDoc
  warnings: string[]
  /** schema key → 类型名 */
  schemaNames: Map<string, string>
  /** 已分配的具名类型名（查重） */
  usedNames: Set<string>
}

/** JSON Pointer 解引用 */
function resolveRef(doc: AnyDoc, ref: string): any {
  if (!ref.startsWith('#/')) throw new FApiError('DOC_INVALID', `暂不支持外部/URI 引用：${ref}`, '请先用工具将外部引用合并进文档')
  const parts = ref.slice(2).split('/')
  let cur: any = doc
  for (const raw of parts) {
    const k = raw.replace(/~1/g, '/').replace(/~0/g, '~')
    cur = cur?.[k]
    if (cur === undefined) throw new FApiError('DOC_INVALID', `$ref 指向不存在：${ref}`)
  }
  return cur
}

/** schema 节点 → TypeIR（$ref 首层展开，循环处挂 ref 占位） */
function schemaToTypeIR(node: any, ctx: Ctx, stack: Set<string>): TypeIR {
  if (node == null) return { kind: 'unknown', reason: '缺 schema' }
  if (typeof node === 'boolean') return node ? { kind: 'unknown', reason: '任意值' } : { kind: 'unknown', reason: '禁止值' }
  if (node.$ref) {
    const ref: string = node.$ref
    const target = resolveRef(ctx.doc, ref)
    const srcKey = ref.includes('/schemas/') || ref.includes('/definitions/') ? ref.split('/').pop()! : ''
    const name = srcKey ? (ctx.schemaNames.get(srcKey) ?? toPascalCase(srcKey)) : 'Unknown'
    void target
    // 具名 schema 一律以 ref 引用（类型/mock 生成时再展开），避免类型树无限膨胀
    return { kind: 'ref', name }
  }

  // 3.1 type 数组：["string","null"] → 过滤 null
  let type = node.type
  if (Array.isArray(type)) {
    const filtered = type.filter((t: string) => t !== 'null')
    if (filtered.length !== type.length) ctx.warnings.push('3.1 nullable type 数组已降级为非空类型')
    type = filtered[0]
  }

  // 枚举 / const
  const enumVals: (string | number)[] | undefined = Array.isArray(node.enum)
    ? node.enum.filter((v: any) => typeof v === 'string' || typeof v === 'number')
    : node.const !== undefined
      ? [node.const]
      : undefined

  // allOf 合并（对象部分合并，冲突后者覆盖）
  if (Array.isArray(node.allOf)) {
    const merged: any = { type: 'object', properties: {}, required: [] }
    const others: TypeIR[] = []
    for (const part of node.allOf) {
      const ir = schemaToTypeIR(part, ctx, stack)
      const raw = part?.$ref ? resolveRef(ctx.doc, part.$ref) : part
      if (raw && (raw.type === 'object' || raw.properties) && ir.kind === 'object') {
        Object.assign(merged.properties, raw.properties)
        for (const r of ir.required ?? []) if (!merged.required.includes(r)) merged.required.push(r)
      } else {
        others.push(ir)
      }
    }
    const objectIR = schemaToTypeIR(merged, ctx, stack)
    if (others.length === 0) return objectIR
    return { kind: 'intersection', parts: [objectIR, ...others] }
  }

  if (Array.isArray(node.oneOf) || Array.isArray(node.anyOf)) {
    const options = (node.oneOf ?? node.anyOf).map((o: any) => schemaToTypeIR(o, ctx, stack))
    const seen = new Set<string>()
    const dedup = options.filter((o: TypeIR) => {
      const sig = JSON.stringify(o)
      if (seen.has(sig)) return false
      seen.add(sig)
      return true
    })
    return dedup.length === 1 ? dedup[0] : { kind: 'union', options: dedup }
  }

  if (type === 'array' || node.items || node.prefixItems) {
    const item = node.prefixItems?.[0] ?? node.items
    return {
      kind: 'array',
      item: item ? schemaToTypeIR(item, ctx, stack) : { kind: 'unknown', reason: '无 items' },
      minItems: typeof node.minItems === 'number' ? node.minItems : undefined,
      maxItems: typeof node.maxItems === 'number' ? node.maxItems : undefined,
    }
  }

  const props = node.properties
  if (type === 'object' || props) {
    const properties: Record<string, TypeIR> = {}
    for (const [k, v] of Object.entries(props ?? {})) {
      properties[k] = schemaToTypeIR(v, ctx, stack)
    }
    const required: string[] = Array.isArray(node.required) ? node.required.filter((r: any) => typeof r === 'string') : []
    if (properties && Object.keys(properties).length) {
      if (node.additionalProperties && typeof node.additionalProperties === 'object') {
        ctx.warnings.push('同时存在 properties 与 additionalProperties，已忽略 additionalProperties')
      }
      return { kind: 'object', properties, required }
    }
    if (node.additionalProperties && typeof node.additionalProperties === 'object') {
      return { kind: 'record', value: schemaToTypeIR(node.additionalProperties, ctx, stack) }
    }
    return { kind: 'object', properties: {}, required: [] }
  }

  if (type === 'string' || type === 'number' || type === 'integer' || type === 'boolean') {
    return {
      kind: 'primitive',
      name: type === 'string' ? 'string' : type === 'boolean' ? 'boolean' : 'number',
      format: typeof node.format === 'string' ? node.format : undefined,
      enum: enumVals,
      pattern: typeof node.pattern === 'string' ? node.pattern : undefined,
      min: node.minLength ?? node.minimum,
      max: node.maxLength ?? node.maximum,
    }
  }

  return { kind: 'unknown', reason: `未识别的 schema（type=${String(type)}）` }
}

/** 2.0 非 body 参数：类型直接写在 parameter 上 → 包装为 schema */
function paramToSchema(param: any): any {
  if (param.schema) return param.schema
  const { name, in: pin, required, description, example, ...rest } = param
  return { description, example, ...rest }
}

function isV2(doc: AnyDoc): boolean {
  return String(doc.swagger ?? '').startsWith('2')
}

/** 注册 components.schemas / definitions 的具名类型 */
function registerNamedTypes(doc: AnyDoc, ctx: Ctx): NamedTypeDef[] {
  const is2 = isV2(doc)
  const defs: AnyDoc = is2 ? (doc.definitions ?? {}) : (doc.components?.schemas ?? {})
  const out: NamedTypeDef[] = []
  for (const key of Object.keys(defs)) {
    let name = ctx.schemaNames.get(key)
    if (!name) {
      const base = toPascalCase(key)
      name = base
      let i = 2
      while (ctx.usedNames.has(name)) name = `${base}${i++}`
      ctx.schemaNames.set(key, name)
      ctx.usedNames.add(name)
    }
    const type = schemaToTypeIR(defs[key], ctx, new Set([ptrOf(defs, key, is2)]))
    out.push({ name, source: key, description: defs[key]?.description, type })
  }
  return out
}

function ptrOf(defs: AnyDoc, key: string, is2: boolean): string {
  return `${is2 ? '#/definitions' : '#/components/schemas'}/${key}`
}

function pickJsonContent(content: any): any {
  if (!content) return undefined
  return content['application/json'] ?? content['*/*'] ?? Object.values(content)[0]
}

/** 方法固定序，保证跨版本 diff 稳定 */
const METHOD_ORDER: HttpMethod[] = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options']

/**
 * 原始文档 → IR。
 * 宽松策略：先尝试严格校验，失败不阻断（真实世界的文档常有小的校验瑕疵）。
 */
export async function parseDocument(rawDoc: Record<string, unknown>): Promise<ParseResult> {
  const doc = rawDoc as AnyDoc
  if (!doc || (!doc.openapi && !doc.swagger)) {
    throw new FApiError('DOC_INVALID', '不是有效的 OpenAPI/Swagger 文档（缺少 openapi 或 swagger 字段）')
  }

  let bundled: AnyDoc
  try {
    bundled = (await new SwaggerParser().bundle(doc as any)) as AnyDoc
  } catch (err) {
    throw new FApiError('DOC_INVALID', `文档解析失败：${err instanceof Error ? err.message : String(err)}`, '请检查文档语法与 $ref 引用', err)
  }

  const warnings: string[] = []
  // 注意：validate() 内部会 dereference 并原地修改文档（$ref 被内联），因此对深拷贝校验
  try {
    await new SwaggerParser().validate(JSON.parse(JSON.stringify(bundled)) as any)
  } catch (err) {
    warnings.push(`文档未通过严格校验（已继续解析）：${err instanceof Error ? err.message.split('\n')[0] : String(err)}`)
  }

  const ctx: Ctx = { doc: bundled, warnings, schemaNames: new Map(), usedNames: new Set() }
  const namedTypes = registerNamedTypes(bundled, ctx)

  const is2 = isV2(bundled)
  const paths: AnyDoc = bundled.paths ?? {}
  const endpoints: EndpointIR[] = []
  const idSeen = new Map<string, number>()

  for (const rawPath of Object.keys(paths)) {
    const pathItem = paths[rawPath]
    if (!pathItem || typeof pathItem !== 'object') continue
    const pathLevelParams: any[] = Array.isArray(pathItem.parameters) ? pathItem.parameters : []

    for (const m of HTTP_METHODS) {
      const op = pathItem[m]
      if (!op || typeof op !== 'object') continue
      if (op.deprecated === true && op['x-fapi-hidden'] === true) continue

      // operationId：优先文档（统一合法化清洗），缺失/非法时派生
      const rawId = typeof op.operationId === 'string' ? op.operationId.trim() : ''
      let id = rawId && isTsIdentifier(rawId) ? rawId : toSafeIdentifier(rawId || deriveOperationId(m, rawPath))
      if (rawId && id !== rawId) {
        warnings.push(`operationId「${rawId}」不是合法标识符，已清洗为 ${id}`)
      }
      const seen = idSeen.get(id) ?? 0
      idSeen.set(id, seen + 1)
      if (seen > 0) {
        const renamed = toSafeIdentifier(`${id}${seen + 1}`)
        warnings.push(`operationId「${id}」重复，已重命名为 ${renamed}（建议文档补齐唯一 operationId）`)
        id = renamed
      }

      // 参数合并：path 级 + operation 级（后者覆盖同名）
      const merged = new Map<string, ParamIR>()
      for (const p of [...pathLevelParams, ...(Array.isArray(op.parameters) ? op.parameters : [])]) {
        if (p?.$ref) continue
        const pin = p.in
        if (pin === 'body' || pin === 'formData') continue // body 单独处理
        const schema = schemaToTypeIR(paramToSchema(p), ctx, new Set())
        const param: ParamIR = {
          name: String(p.name),
          in: pin === 'header' ? 'header' : pin === 'query' ? 'query' : 'path',
          required: pin === 'path' ? true : Boolean(p.required),
          type: schema,
          description: typeof p.description === 'string' ? p.description : undefined,
          example: p.example !== undefined ? String(p.example) : undefined,
        }
        merged.set(`${param.in}·${param.name}`, param)
      }

      // 请求体：3.x requestBody / 2.0 body 参数
      let body: BodyIR | undefined
      if (!is2 && op.requestBody) {
        const schema = pickJsonContent(op.requestBody.content)?.schema
        if (schema) {
          body = {
            required: Boolean(op.requestBody.required),
            type: schemaToTypeIR(schema, ctx, new Set()),
            description: typeof op.requestBody.description === 'string' ? op.requestBody.description : undefined,
          }
        }
      } else if (is2) {
        const bodyParam = [...pathLevelParams, ...(op.parameters ?? [])].find((p: any) => p?.in === 'body')
        if (bodyParam) {
          body = {
            required: Boolean(bodyParam.required),
            type: schemaToTypeIR(bodyParam.schema ?? bodyParam, ctx, new Set()),
            description: typeof bodyParam.description === 'string' ? bodyParam.description : undefined,
          }
        }
      }

      // 响应
      const responses: ResponseIR[] = []
      const resps: AnyDoc = op.responses ?? {}
      for (const status of Object.keys(resps)) {
        const r = resps[status]
        if (!r || r.$ref) continue
        const schema = is2 ? r.schema : pickJsonContent(r.content)?.schema
        responses.push({
          status,
          description: typeof r.description === 'string' ? r.description : undefined,
          type: schema ? schemaToTypeIR(schema, ctx, new Set()) : { kind: 'unknown', reason: '无响应体' },
        })
      }
      if (!responses.length) {
        responses.push({ status: 'default', description: '无响应体', type: { kind: 'unknown', reason: '无响应体' } })
      }
      responses.sort((a, b) => {
        const an = Number.parseInt(a.status, 10)
        const bn = Number.parseInt(b.status, 10)
        if (Number.isNaN(an) || Number.isNaN(bn)) return a.status === 'default' ? 1 : b.status === 'default' ? -1 : 0
        return an - bn
      })

      const tags: string[] = Array.isArray(op.tags) && op.tags.length ? op.tags.map(String) : ['default']
      endpoints.push({
        id,
        method: m as HttpMethod,
        path: rawPath,
        tag: tags[0],
        summary: typeof op.summary === 'string' ? op.summary : undefined,
        description: typeof op.description === 'string' ? op.description : undefined,
        deprecated: op.deprecated === true ? true : undefined,
        params: [...merged.values()],
        body,
        responses,
      })
    }
  }

  // 排序：tag → path → 方法固定序（决定生成文件内顺序与 UI 树顺序）
  endpoints.sort((a, b) => {
    if (a.tag !== b.tag) return a.tag.localeCompare(b.tag)
    if (a.path !== b.path) return a.path.localeCompare(b.path)
    return METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method)
  })

  if (!endpoints.length) {
    throw new FApiError('DOC_INVALID', '文档中没有发现任何端点', '请确认 paths 下定义了接口')
  }

  return {
    endpoints,
    namedTypes,
    warnings,
    specVersion: is2 ? `2.${bundled.swagger?.split('.')[1] ?? '0'}` : String(bundled.openapi),
  }
}
