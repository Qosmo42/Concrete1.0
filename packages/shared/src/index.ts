import type { EndpointIR } from './ir.js'

export * from './ir.js'
export * from './config.js'
export * from './naming.js'

/** 版本 manifest（.fapi/manifest.json）结构 */
export interface VersionEntry {
  v: number
  genAt: string
  docHash: string
  summary: { added: number; removed: number; changed: number; endpoints: number }
  /** 该版本生成的全部文件（相对项目根） */
  files: string[]
  note?: string
}

export interface ProjectManifest {
  current: number
  versions: VersionEntry[]
}

export interface FApiManifest {
  [project: string]: ProjectManifest
}

/** 生成状态（.fapi/state/<project>.json）：上次生成文件内容 hash，用于手改检测 */
export interface GenState {
  lastGenAt: string
  docHash: string
  files: Record<string, string>
}

/** mock 模块默认导出结构（mocks/**\/*.mock.ts） */
export interface MockModule {
  status: number
  delay: number
  /** 稳定 seed；random 策略时为 undefined */
  seed?: string
  body: unknown
}

/** mock 开关状态（.fapi/mock-state.json） */
export interface MockState {
  enabled: boolean
  perProject?: Record<string, boolean>
  updatedAt?: string
}

/** 项目级全局认证与预执行脚本（.fapi/auth-config.json，按项目名命名空间） */
export interface ProjectAuthConfig {
  /** 全局认证头：随每个真实请求发送；优先级 低于环境配置头 与 请求级头 */
  headers: Record<string, string>
  /** 发送前脚本：node vm 沙箱执行，可通过 request 对象修改 headers/query/body/path */
  preRequestScript?: string
}
export type AuthConfigMap = Record<string, ProjectAuthConfig>

/** 端点级结构化 diff 结果 */
export interface FieldDiff {
  path: string
  from: string
  to: string
}
export interface EndpointChange {
  id: string
  kind: 'added' | 'removed' | 'changed'
  endpoint?: EndpointIR
  fields?: FieldDiff[]
}
export interface IRDiffResult {
  added: EndpointIR[]
  removed: EndpointIR[]
  changed: { id: string; fields: FieldDiff[] }[]
}
