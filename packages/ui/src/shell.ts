import { useOutletContext } from 'react-router'
import type { EndpointIR, NamedTypeDef } from '@fapi/shared'
import type { ProjectInfo } from './api'

type ViewKey = 'docs' | 'mock' | 'request' | 'versions'

/** Shell（布局层）通过 Outlet context 下发给各视图的共享数据与动作 */
export interface ShellContext {
  project: string
  currentInfo?: ProjectInfo
  endpoints: EndpointIR[]
  selected: EndpointIR | null
  namedTypes: Map<string, NamedTypeDef>
  /** 当前生成版本（顶栏徽标 / Mock seed 展示用） */
  version: number
  mockOn: boolean
  toggleMock: (v: boolean) => void
  env: string
  setEnv: (v: string) => void
  versionList: VersionListState | null
  versionSel: number | null
  selectVersion: (v: number) => void
  view: ViewKey
  /** 在当前视图下打开指定端点（写入 URL） */
  openEndpoint: (id: string) => void
  toast: (t: string, e?: boolean) => void
}

export function useShell(): ShellContext {
  return useOutletContext<ShellContext>()
}

export interface VersionListState {
  current: number
  versions: { v: number; genAt: string; docHash: string; summary: { added: number; removed: number; changed: number; endpoints: number } }[]
}
