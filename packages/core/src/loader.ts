import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import yaml from 'js-yaml'
import { FApiError } from './errors.js'
import type { ResolvedProject } from '@fapi/shared'

export interface LoadedDocument {
  rawDoc: Record<string, unknown>
  /** sha256 前 12 位，用于「文档未变化则跳过生成」 */
  docHash: string
  /** 来源描述（路径或 URL），供报告展示 */
  displaySource: string
}

/** 解析 YAML / JSON 文本（按内容嗅探） */
export function parseSpecText(text: string): Record<string, unknown> {
  const trimmed = text.trim()
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, unknown>
  }
  const doc = yaml.load(text)
  if (!doc || typeof doc !== 'object') {
    throw new FApiError('DOC_INVALID', '文档内容不是有效的 JSON / YAML 对象')
  }
  return doc as Record<string, unknown>
}

export function docHashOf(rawDoc: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(rawDoc)).digest('hex').slice(0, 12)
}

/**
 * 加载接口文档：本地路径（相对 root）或线上 URL。
 * 线上地址 10s 超时、2 次指数退避重试。
 */
export async function loadDocument(
  project: ResolvedProject,
  opts: { root: string },
): Promise<LoadedDocument> {
  const src = project.source
  if (src.type === 'file') {
    const abs = path.isAbsolute(src.path) ? src.path : path.resolve(opts.root, src.path)
    let text: string
    try {
      text = await readFile(abs, 'utf8')
    } catch (err) {
      throw new FApiError(
        'DOC_UNREACHABLE',
        `无法读取本地文档：${abs}`,
        '请检查 fapi.config.ts 中 source.path 是否正确',
        err,
      )
    }
    const rawDoc = parseSpecText(text)
    return { rawDoc, docHash: docHashOf(rawDoc), displaySource: src.path }
  }

  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)))
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), 10_000)
    try {
      const resp = await fetch(src.url, { headers: src.headers, signal: ac.signal })
      if (!resp.ok) {
        throw new FApiError(
          'DOC_UNREACHABLE',
          `文档 URL 返回 ${resp.status} ${resp.statusText}：${src.url}`,
          attempt < 2 ? '将自动重试…' : '已重试 2 次仍失败，请检查地址或 headers 配置',
        )
      }
      const text = await resp.text()
      const rawDoc = parseSpecText(text)
      return { rawDoc, docHash: docHashOf(rawDoc), displaySource: src.url }
    } catch (err) {
      lastErr = err
      if (err instanceof FApiError && attempt === 2) throw err
    } finally {
      clearTimeout(timer)
    }
  }
  const reason = lastErr instanceof Error ? lastErr.message : String(lastErr)
  throw new FApiError('DOC_UNREACHABLE', `文档 URL 拉取失败：${src.url}（${reason}）`, '请检查网络与地址配置', lastErr)
}
