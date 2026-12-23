import { createHash } from 'node:crypto'
import { existsSync, writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import {
  mockSeed,
  toKebab,
  type EndpointIR,
  type FApiManifest,
  type IRDiffResult,
  type NamedTypeDef,
  type ResolvedProject,
} from '@fapi/shared'
import { diffIR } from './diff.js'
import { loadDocument } from './loader.js'
import { parseDocument } from './parse.js'
import { mockBodyOfType } from './mockgen.js'
import {
  renderHttpFile,
  renderIndexFile,
  renderMockFileSource,
  renderServiceFile,
  renderTypesFile,
} from './servicegen.js'
import { FApiError } from './errors.js'
import { readManifest, readSnapshot, readState, snapshotVersion, writeState } from './versioning.js'

/** 生成编排：加载 → 解析 → diff → 生成 → 写盘 → 版本快照 */

export interface GenerateOptions {
  /** 业务项目根（fapi.config.ts 所在目录） */
  root: string
  project: ResolvedProject
  force?: boolean
  dry?: boolean
  /** 只生成 service 或 mock（缺省全部） */
  only?: 'service' | 'mock'
  /** 文档未变化时跳过（默认 true） */
  skipUnchanged?: boolean
  /** 全局 history 配置（CLI 从 fapi.config.ts 读出后传入） */
  history?: { keep: number; gitignore: boolean }
}

export interface GenReport {
  project: string
  /** null 表示因 docHash 未变化跳过 */
  version: { from: number; to: number } | null
  skippedUnchanged?: true
  endpointCount: number
  diff: { added: string[]; removed: string[]; changed: string[] }
  written: string[]
  skippedModified: string[]
  /** 已从文档移除、随之清理的旧生成文件 */
  removedFiles: string[]
  createdHttpAdapter?: string
  warnings: string[]
  docHash: string
}

function fileHash(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16)
}

export async function generateForProject(opts: GenerateOptions): Promise<GenReport> {
  const { root, project } = opts
  const serviceDir = path.join(project.output.service, project.name)
  const mockDir = path.join(project.output.mock, project.name)

  const loaded = await loadDocument(project, { root })
  const manifest = readManifest(root)
  const entry = manifest[project.name]

  // 文档未变化 → 跳过（--force 可强制重新生成）
  if (opts.skipUnchanged !== false && entry?.versions.length && entry.versions.at(-1)?.docHash === loaded.docHash && !opts.force) {
    return {
      project: project.name,
      version: null,
      skippedUnchanged: true,
      endpointCount: entry.versions.at(-1)!.summary.endpoints,
      diff: { added: [], removed: [], changed: [] },
      written: [],
      skippedModified: [],
      removedFiles: [],
      warnings: [],
      docHash: loaded.docHash,
    }
  }

  const parsed = await parseDocument(loaded.rawDoc)

  // tag 过滤
  let endpoints = parsed.endpoints
  if (project.exclude?.length) {
    const excluded = new Set(project.exclude)
    endpoints = endpoints.filter((e) => !excluded.has(e.tag))
  }
  if (project.include?.length) {
    const included = new Set(project.include)
    endpoints = endpoints.filter((e) => included.has(e.tag))
  }
  if (!endpoints.length) {
    throw new FApiError('GEN_FAILED', `项目 ${project.name} 过滤后没有可用端点`, '请检查 include/exclude 配置')
  }

  const namedTypes: NamedTypeDef[] = parsed.namedTypes
  const namedMap = new Map(namedTypes.map((d) => [d.name, d]))

  // 与上一版 diff（供报告与版本摘要）
  let prevEndpoints: EndpointIR[] = []
  const prevVersion = entry?.current ?? 0
  if (prevVersion > 0) {
    try {
      prevEndpoints = readSnapshot(root, project.name, prevVersion).endpoints
    } catch {
      prevEndpoints = []
    }
  }
  const diff: IRDiffResult = diffIR(prevEndpoints, endpoints)
  const nextVersion = prevVersion + 1

  // —— 组装生成内容 ——
  const files = new Map<string, string>()
  const genFiles = new Set<string>() // 参与版本快照与手改检测的生成文件

  const tags = [...new Set(endpoints.map((e) => e.tag))]
  if (opts.only !== 'mock') {
    files.set(path.join(serviceDir, 'types.ts'), renderTypesFile(project, nextVersion, loaded.docHash, namedTypes))
    for (const tag of tags) {
      const eps = endpoints.filter((e) => e.tag === tag)
      files.set(path.join(serviceDir, `${toKebab(tag)}.ts`), renderServiceFile(project, nextVersion, loaded.docHash, tag, eps, namedMap))
    }
    files.set(path.join(serviceDir, 'index.ts'), renderIndexFile(project, nextVersion, tags))
    genFiles.add(path.join(serviceDir, 'types.ts'))
    genFiles.add(path.join(serviceDir, 'index.ts'))
    for (const tag of tags) genFiles.add(path.join(serviceDir, `${toKebab(tag)}.ts`))
  }

  if (opts.only !== 'service') {
    for (const ep of endpoints) {
      const resp = ep.responses.find((r) => r.status === '200') ?? ep.responses.find((r) => /^2/.test(r.status)) ?? ep.responses[0]
      const body = mockBodyOfType(resp.type, { namedTypes: namedMap, maxArrayLength: project.mock.maxArrayLength })
      const content = renderMockFileSource({
        projectName: project.name,
        operationId: ep.id,
        version: nextVersion,
        status: 200,
        delay: project.mock.delay,
        seed: project.mock.seedStrategy === 'stable' ? mockSeed(project.name, ep.id, nextVersion) : '',
        body,
      })
      files.set(path.join(mockDir, `${ep.id}.mock.ts`), content)
      genFiles.add(path.join(mockDir, `${ep.id}.mock.ts`))
    }
  }

  // http 适配器：仅缺省时创建（用户所有，永不覆盖）
  let createdHttpAdapter: string | undefined
  const httpRel = path.join(project.output.service, 'http.ts')
  if (opts.only !== 'mock' && !existsSync(path.join(root, httpRel))) {
    files.set(httpRel, renderHttpFile(project))
    createdHttpAdapter = httpRel
  }

  // —— 手改检测：磁盘内容 ≠ 上次生成内容 → 跳过（--force 覆盖）——
  const state = readState(root, project.name)
  const written: string[] = []
  const skippedModified: string[] = []
  /** 已从文档移除、随之清理的旧生成文件（dry 模式恒为空） */
  const staleFiles: string[] = []
  const toWrite = new Map<string, string>()

  for (const [rel, content] of files) {
    const isGen = genFiles.has(rel)
    const abs = path.join(root, rel)
    if (isGen && state?.files?.[rel] && existsSync(abs)) {
      let disk = ''
      try {
        disk = readFileSync(abs, 'utf8')
      } catch {
        disk = ''
      }
      if (fileHash(disk) !== state.files[rel] && !opts.force) {
        skippedModified.push(rel)
        continue
      }
    }
    toWrite.set(rel, content)
    written.push(rel)
  }

  if (!opts.dry) {
    for (const [rel, content] of toWrite) {
      const abs = path.join(root, rel)
      mkdirSync(path.dirname(abs), { recursive: true })
      writeFileSync(abs, content)
    }

    // 清理上一版遗留的生成文件（端点/类型已从文档移除），范围跟随 only
    if (state?.files) {
      const servicePrefix = project.output.service + '/'
      const mockPrefix = project.output.mock + '/'
      for (const rel of Object.keys(state.files)) {
        const inService = rel.startsWith(servicePrefix)
        const inMock = rel.startsWith(mockPrefix)
        const scopeOk = opts.only === 'service' ? inService : opts.only === 'mock' ? inMock : inService || inMock
        if (!scopeOk || toWrite.has(rel)) continue
        const abs = path.join(root, rel)
        if (existsSync(abs)) {
          rmSync(abs)
          staleFiles.push(rel)
        }
      }
      if (staleFiles.length) {
        for (const rel of staleFiles) delete state.files[rel]
      }
    }

    // 更新 state（记录本次生成内容 hash，供下次手改检测）
    const newFiles: Record<string, string> = { ...(state?.files ?? {}) }
    for (const rel of genFiles) {
      if (toWrite.has(rel)) newFiles[rel] = fileHash(toWrite.get(rel)!)
    }
    writeState(root, project.name, {
      lastGenAt: new Date().toISOString(),
      docHash: loaded.docHash,
      files: newFiles,
    })

    // 版本快照（仅生成成功且实际写盘后）
    snapshotVersion(
      {
        root,
        project: project.name,
        version: nextVersion,
        docHash: loaded.docHash,
        entry: {
          v: nextVersion,
          genAt: new Date().toISOString(),
          docHash: loaded.docHash,
          summary: {
            added: diff.added.length,
            removed: diff.removed.length,
            changed: diff.changed.length,
            endpoints: endpoints.length,
          },
          files: [...genFiles].filter((f) => toWrite.has(f)),
        },
        files: new Map([...toWrite].filter(([rel]) => genFiles.has(rel))),
        endpoints,
        namedTypes,
      },
      opts.history?.keep ?? 10,
    )
  }

  const warnings = parsed.warnings.slice()
  if (!opts.dry && opts.history?.gitignore !== false) {
    warnings.push(...appendGitignoreEntries(root))
  }
  return {
    project: project.name,
    version: { from: prevVersion, to: nextVersion },
    endpointCount: endpoints.length,
    diff: {
      added: diff.added.map((e) => `${e.method.toUpperCase()} ${e.path}（${e.id}）`),
      removed: diff.removed.map((e) => `${e.method.toUpperCase()} ${e.path}（${e.id}）`),
      changed: diff.changed.map((c) => `${c.id}：${c.fields.length} 处变更`),
    },
    written,
    skippedModified,
    removedFiles: staleFiles,
    createdHttpAdapter,
    warnings,
    docHash: loaded.docHash,
  }
}

export function readProjectEndpoints(root: string, project: string, version?: number): EndpointIR[] {
  const manifest: FApiManifest = readManifest(root)
  const entry = manifest[project]
  if (!entry) throw new FApiError('VERSION_NOT_FOUND', `项目 ${project} 尚未生成过`, '先执行 fapi gen')
  const v = version ?? entry.current
  return readSnapshot(root, project, v).endpoints
}

const GITIGNORE_ENTRIES = ['# fapi 生成历史（可按需改为提交以共享版本轨迹）', '.fapi/', '# 全局认证凭据不入库', '.fapi/auth-config.json']

/** history.gitignore 配置：把 .fapi/ 写入业务项目 .gitignore（幂等），返回提示信息 */
function appendGitignoreEntries(root: string): string[] {
  const abs = path.join(root, '.gitignore')
  let existing = ''
  try {
    existing = readFileSync(abs, 'utf8')
  } catch {
    /* 文件不存在则创建 */
  }
  const has = (entry: string) => existing.split('\n').some((line) => line.trim() === entry)
  const missing = GITIGNORE_ENTRIES.filter((e) => e.startsWith('.') && !has(e))
  if (!missing.length) return []
  const content = (existing && !existing.endsWith('\n') ? existing + '\n' : existing) + missing.join('\n') + '\n'
  writeFileSync(abs, content)
  return [`.gitignore 已追加忽略条目：${missing.join(' ')}`]
}
