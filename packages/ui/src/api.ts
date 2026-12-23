import type { AuthConfigMap, EndpointIR, MockState, NamedTypeDef, VersionEntry } from '@fapi/shared'

/** 本地服务 REST 客户端（开发时经 vite 代理，生产同源托管） */

async function j<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, { headers: { 'content-type': 'application/json' }, ...init })
  if (!resp.ok) {
    const body = (await resp.json().catch(() => ({}))) as { message?: string; hint?: string; error?: string; logs?: string[] }
    const err = new Error(body.message ? `${body.message}${body.hint ? `\n↳ ${body.hint}` : ''}` : `${resp.status} ${resp.statusText}`) as Error & { payload?: unknown }
    err.payload = body
    throw err
  }
  return (await resp.json()) as T
}

export interface ProjectInfo {
  name: string
  endpointCount: number
  version: number
  docHash: string
  lastGenAt: string
  environments: { name: string; baseURL: string; headers?: Record<string, string> }[]
}

export const api = {
  health: () => j<{ ok: boolean; version: string }>('/api/health'),
  projects: () => j<ProjectInfo[]>('/api/projects'),
  endpoints: (project: string) => j<EndpointIR[]>(`/api/projects/${encodeURIComponent(project)}/endpoints`),
  namedTypes: (project: string) => j<NamedTypeDef[]>(`/api/projects/${encodeURIComponent(project)}/named-types`),
  endpoint: (project: string, id: string) =>
    j<{ endpoint: EndpointIR; namedTypes: unknown }>(`/api/projects/${encodeURIComponent(project)}/endpoints/${encodeURIComponent(id)}`),
  mockRun: (project: string, endpointId: string, status?: number, delay?: number) =>
    j<{ status: number; delay: number; headers: Record<string, string>; body: unknown }>('/api/mock-run', {
      method: 'POST',
      body: JSON.stringify({ project, endpointId, status, delay }),
    }),
  proxy: (payload: { project: string; env: string; method: string; path: string; query?: Record<string, string>; headers?: Record<string, string>; body?: unknown }) =>
    j<{ status: number | string; timeMs: number; sizeBytes: number; headers: Record<string, string>; body: unknown; logs?: string[] }>('/api/proxy', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  versions: (project: string) => j<{ current: number; versions: VersionEntry[] }>(`/api/versions/${encodeURIComponent(project)}`),
  versionDiff: (project: string, to: number, against?: number) =>
    j<{ from: number; to: number; added: EndpointIR[]; removed: EndpointIR[]; changed: { id: string; method: string; path: string; fields: { path: string; from: string; to: string }[] }[] }>(
      `/api/versions/${encodeURIComponent(project)}/${to}/diff${against ? `?against=${against}` : ''}`,
    ),
  rollback: (project: string, to: number) => j<{ ok: boolean; restoredFiles: number }>(`/api/projects/${encodeURIComponent(project)}/rollback`, { method: 'POST', body: JSON.stringify({ to }) }),
  authConfig: () => j<AuthConfigMap>('/api/auth-config'),
  saveAuthConfig: (project: string, headers: Record<string, string>, preRequestScript: string) =>
    j<{ headers: Record<string, string>; preRequestScript: string }>('/api/auth-config', {
      method: 'PUT',
      body: JSON.stringify({ project, headers, preRequestScript }),
    }),
  mockState: () => j<MockState>('/api/mock-state'),
  setMockState: (patch: Partial<MockState>) => j<MockState>('/api/mock-state', { method: 'PUT', body: JSON.stringify(patch) }),
}

export type { AuthConfigMap, EndpointIR, MockState, NamedTypeDef, VersionEntry }
