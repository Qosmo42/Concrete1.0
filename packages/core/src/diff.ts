import type { EndpointIR, FieldDiff, IRDiffResult, TypeIR } from '@fapi/shared'

/** 端点级结构化 diff：id 集合增删 → 字段级变更 */

function sig(t: TypeIR | undefined): string {
  return JSON.stringify(t ?? null)
}

function typeSummary(t: TypeIR | undefined): string {
  if (!t) return '（无）'
  const s = sig(t)
  return s.length > 24 ? `结构已变更（${s.length} 字节签名）` : s
}

/** 提取对象顶层属性名，用于响应/请求体的字段增删明细 */
function topLevelProps(t: TypeIR | undefined): Record<string, TypeIR> {
  if (!t) return {}
  if (t.kind === 'object') return t.properties
  return {}
}

export function diffIR(prev: EndpointIR[], next: EndpointIR[]): IRDiffResult {
  const prevById = new Map(prev.map((e) => [e.id, e]))
  const nextById = new Map(next.map((e) => [e.id, e]))

  const added = next.filter((e) => !prevById.has(e.id))
  const removed = prev.filter((e) => !nextById.has(e.id))
  const changed: { id: string; fields: FieldDiff[] }[] = []

  for (const [id, nxt] of nextById) {
    const old = prevById.get(id)
    if (!old) continue
    const fields: FieldDiff[] = []

    if (old.path !== nxt.path) fields.push({ path: 'path', from: old.path, to: nxt.path })
    if (old.method !== nxt.method) fields.push({ path: 'method', from: old.method, to: nxt.method })
    if (Boolean(old.deprecated) !== Boolean(nxt.deprecated)) {
      fields.push({ path: 'deprecated', from: String(Boolean(old.deprecated)), to: String(Boolean(nxt.deprecated)) })
    }

    // 参数（按 in·name 对齐）
    const oldParams = new Map(old.params.map((p) => [`${p.in}·${p.name}`, p]))
    const newParams = new Map(nxt.params.map((p) => [`${p.in}·${p.name}`, p]))
    for (const [key, p] of newParams) {
      if (!oldParams.has(key)) {
        fields.push({ path: `params.${key}`, from: '（无）', to: sig(p.type).slice(0, 60) })
      }
    }
    for (const [key, p] of oldParams) {
      if (!newParams.has(key)) {
        fields.push({ path: `params.${key}`, from: sig(p.type).slice(0, 60), to: '（无）' })
      }
    }

    // 请求体
    if (sig(old.body?.type) !== sig(nxt.body?.type)) {
      const oldProps = topLevelProps(old.body?.type)
      const newProps = topLevelProps(nxt.body?.type)
      let detailed = false
      for (const k of Object.keys(newProps)) {
        if (!(k in oldProps)) {
          fields.push({ path: `requestBody.${k}`, from: '（无）', to: sig(newProps[k]).slice(0, 60) })
          detailed = true
        }
      }
      for (const k of Object.keys(oldProps)) {
        if (!(k in newProps)) {
          fields.push({ path: `requestBody.${k}`, from: sig(oldProps[k]).slice(0, 60), to: '（无）' })
          detailed = true
        }
      }
      if (!detailed) fields.push({ path: 'requestBody', from: '旧结构', to: '新结构' })
    }

    // 响应（按 status 对齐）
    const oldResp = new Map(old.responses.map((r) => [r.status, r]))
    const newResp = new Map(nxt.responses.map((r) => [r.status, r]))
    for (const [status, r] of newResp) {
      const o = oldResp.get(status)
      if (!o) {
        fields.push({ path: `responses.${status}`, from: '（无）', to: typeSummary(r.type) })
        continue
      }
      const oldProps = topLevelProps(o.type)
      const newProps = topLevelProps(r.type)
      for (const k of Object.keys(newProps)) {
        if (!(k in oldProps)) fields.push({ path: `responses.${status}.${k}`, from: '（无）', to: sig(newProps[k]).slice(0, 60) })
      }
      for (const k of Object.keys(oldProps)) {
        if (!(k in newProps)) fields.push({ path: `responses.${status}.${k}`, from: sig(oldProps[k]).slice(0, 60), to: '（无）' })
      }
    }
    for (const status of oldResp.keys()) {
      if (!newResp.has(status)) fields.push({ path: `responses.${status}`, from: typeSummary(oldResp.get(status)!.type), to: '（无）' })
    }

    if (fields.length) changed.push({ id, fields })
  }

  return { added, removed, changed }
}
