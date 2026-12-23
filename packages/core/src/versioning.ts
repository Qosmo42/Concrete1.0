import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import {
  type EndpointIR,
  type FApiManifest,
  type GenState,
  type NamedTypeDef,
  type ProjectManifest,
  type VersionEntry,
} from '@fapi/shared'
import { FApiError } from './errors.js'

/** 版本管理：manifest / 快照（全量）/ 回滚。全部位于业务项目根的 .fapi/ 下。 */

export const FAPI_DIR = '.fapi'
const MANIFEST_REL = `${FAPI_DIR}/manifest.json`
const HISTORY_REL = `${FAPI_DIR}/history`
const STATE_REL = `${FAPI_DIR}/state`

export function readManifest(root: string): FApiManifest {
  const abs = path.join(root, MANIFEST_REL)
  if (!existsSync(abs)) return {}
  try {
    return JSON.parse(readFileSync(abs, 'utf8')) as FApiManifest
  } catch {
    return {}
  }
}

export function writeManifest(root: string, manifest: FApiManifest): void {
  const abs = path.join(root, MANIFEST_REL)
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, JSON.stringify(manifest, null, 2) + '\n')
}

export function manifestEntry(manifest: FApiManifest, project: string): ProjectManifest | undefined {
  return manifest[project]
}

export function readState(root: string, project: string): GenState | undefined {
  const abs = path.join(root, STATE_REL, `${project}.json`)
  if (!existsSync(abs)) return undefined
  try {
    return JSON.parse(readFileSync(abs, 'utf8')) as GenState
  } catch {
    return undefined
  }
}

export function writeState(root: string, project: string, state: GenState): void {
  const abs = path.join(root, STATE_REL, `${project}.json`)
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, JSON.stringify(state, null, 2) + '\n')
}

export interface SnapshotInput {
  root: string
  project: string
  version: number
  docHash: string
  entry: VersionEntry
  /** 生成的全部文件（相对路径 → 内容） */
  files: Map<string, string>
  endpoints: EndpointIR[]
  namedTypes: NamedTypeDef[]
}

/** 写入一个版本的完整快照并更新 manifest（滚动保留 keep 版） */
export function snapshotVersion(input: SnapshotInput, keep: number): void {
  const dir = path.join(input.root, HISTORY_REL, input.project, `v${input.version}`)
  mkdirSync(path.join(dir, 'files'), { recursive: true })
  for (const [rel, content] of input.files) {
    const abs = path.join(dir, 'files', rel)
    mkdirSync(path.dirname(abs), { recursive: true })
    writeFileSync(abs, content)
  }
  writeFileSync(
    path.join(dir, 'ir.json'),
    JSON.stringify({ endpoints: input.endpoints, namedTypes: input.namedTypes }, null, 2),
  )

  const manifest = readManifest(input.root)
  const entry = manifest[input.project] ?? { current: 0, versions: [] }
  entry.current = input.version
  entry.versions.push(input.entry)
  entry.versions = entry.versions.slice(-keep)
  manifest[input.project] = entry
  writeManifest(input.root, manifest)
}

export interface SnapshotData {
  entry: VersionEntry
  endpoints: EndpointIR[]
  namedTypes: NamedTypeDef[]
  /** 相对路径 → 内容 */
  files: Map<string, string>
}

/** 读取某版本快照 */
export function readSnapshot(root: string, project: string, version: number): SnapshotData {
  const dir = path.join(root, HISTORY_REL, project, `v${version}`)
  if (!existsSync(dir)) {
    throw new FApiError('VERSION_NOT_FOUND', `项目 ${project} 没有 v${version} 快照`, '可用 fapi list 查看已有版本')
  }
  const entry = readManifest(root)[project]?.versions.find((v) => v.v === version)
  const ir = JSON.parse(readFileSync(path.join(dir, 'ir.json'), 'utf8')) as { endpoints: EndpointIR[]; namedTypes: NamedTypeDef[] }
  const files = new Map<string, string>()
  collectFiles(path.join(dir, 'files'), '', files)
  return { entry: entry ?? { v: version, genAt: '', docHash: '', summary: { added: 0, removed: 0, changed: 0, endpoints: ir.endpoints.length }, files: [...files.keys()] }, endpoints: ir.endpoints, namedTypes: ir.namedTypes, files }
}

function collectFiles(base: string, rel: string, out: Map<string, string>): void {
  const abs = path.join(base, rel)
  if (!existsSync(abs)) return
  for (const name of readdirSafe(abs)) {
    const relNext = rel ? `${rel}/${name}` : name
    const absNext = path.join(base, relNext)
    if (statIsDir(absNext)) collectFiles(base, relNext, out)
    else out.set(relNext, readFileSync(absNext, 'utf8'))
  }
}

function readdirSafe(abs: string): string[] {
  try {
    return readdirSync(abs)
  } catch {
    return []
  }
}
function statIsDir(abs: string): boolean {
  try {
    return statSync(abs).isDirectory()
  } catch {
    return false
  }
}

/** 清理某项目的指定版本快照 */
export function removeSnapshot(root: string, project: string, version: number): void {
  const dir = path.join(root, HISTORY_REL, project, `v${version}`)
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
}
