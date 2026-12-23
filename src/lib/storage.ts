import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { idbDelete, idbGet, idbListKeys, idbSet } from './v2/indexedDb'

export interface VaultFileEntry {
  path: string
  name: string
  is_dir: boolean
  size: number
  modified_ms: number
}

export interface GitStatusInfo {
  git_available: boolean
  is_repo: boolean
  branch: string
  changed_files: number
  summary: string
}

const BROWSER_PREFIX = 'cinnabar_vault_v1::'
const RECENTS_KEY = 'cinnabar_recent_vaults_v1'

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window
}

export function getRecentVaults(): string[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

export function pushRecentVault(path: string): void {
  const clean = path.trim()
  if (!clean) return
  const next = [clean, ...getRecentVaults().filter((p) => p !== clean)].slice(0, 12)
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next))
  } catch {
    // ignore quota errors
  }
}

export function removeRecentVault(path: string): void {
  const next = getRecentVaults().filter((p) => p !== path)
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next))
  } catch {
    // ignore quota errors
  }
}

class BrowserVaultBackend {
  private prefix(vaultId: string) {
    return `${BROWSER_PREFIX}${vaultId}::`
  }

  async setActiveVault(path: string): Promise<string> {
    return path
  }

  async listFiles(vaultId: string): Promise<VaultFileEntry[]> {
    const pfx = this.prefix(vaultId)
    const keys = new Set<string>()
    try {
      const idbKeys = await idbListKeys(pfx)
      for (const k of idbKeys) keys.add(k)
    } catch {
      // fall back to localStorage
    }
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && k.startsWith(pfx)) keys.add(k)
      }
    }
    const out: VaultFileEntry[] = []
    for (const k of keys) {
      const rel = k.slice(pfx.length)
      out.push({
        path: rel,
        name: rel.split('/').pop() || rel,
        is_dir: false,
        size: 0,
        modified_ms: Date.now(),
      })
    }
    return out.sort((a, b) => a.path.localeCompare(b.path))
  }

  async readFile(vaultId: string, relPath: string): Promise<string> {
    const key = this.prefix(vaultId) + relPath
    try {
      const v = await idbGet(key)
      if (v !== null) return v
    } catch {
      // fallback to localStorage
    }
    if (typeof localStorage !== 'undefined') {
      const legacy = localStorage.getItem(key)
      if (legacy !== null) {
        // Migrate lazily into IndexedDB
        void idbSet(key, legacy).catch(() => {})
        return legacy
      }
    }
    throw new Error(`File not found: ${relPath}`)
  }

  async writeFile(vaultId: string, relPath: string, content: string): Promise<void> {
    const key = this.prefix(vaultId) + relPath
    try {
      await idbSet(key, content)
    } catch {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, content)
    }
  }

  async exists(vaultId: string, relPath: string): Promise<boolean> {
    const key = this.prefix(vaultId) + relPath
    try {
      if ((await idbGet(key)) !== null) return true
    } catch {
      // ignore
    }
    return typeof localStorage !== 'undefined' && localStorage.getItem(key) !== null
  }

  async createDir(_vaultId: string, _relPath: string): Promise<void> {
    // virtual in browser storage
  }

  async deletePath(vaultId: string, relPath: string): Promise<void> {
    const pfx = this.prefix(vaultId)
    const key = pfx + relPath
    try {
      await idbDelete(key)
      const children = await idbListKeys(pfx + relPath.replace(/\/$/, '') + '/')
      for (const c of children) await idbDelete(c)
    } catch {
      // ignore
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key)
      const dirPrefix = pfx + relPath.replace(/\/$/, '') + '/'
      const toRemove: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && k.startsWith(dirPrefix)) toRemove.push(k)
      }
      for (const k of toRemove) localStorage.removeItem(k)
    }
  }

  async renamePath(vaultId: string, from: string, to: string): Promise<void> {
    const content = await this.readFile(vaultId, from)
    await this.writeFile(vaultId, to, content)
    await this.deletePath(vaultId, from)
  }

  async writeBinaryFile(_vaultId: string, _relPath: string, _bytes: Uint8Array): Promise<void> {
    // Triggered as direct download on export in browser mode
  }

  async gitStatus(): Promise<GitStatusInfo> {
    return {
      git_available: false,
      is_repo: false,
      branch: '',
      changed_files: 0,
      summary: 'Available in desktop Tauri app',
    }
  }

  async gitInit(): Promise<string> {
    throw new Error('Git helper is only available in the desktop app.')
  }

  async gitCommitBackup(_msg: string): Promise<string> {
    throw new Error('Git helper is only available in the desktop app.')
  }
}

class TauriVaultBackend {
  async setActiveVault(path: string): Promise<string> {
    return invoke<string>('set_active_vault', { path })
  }

  async listFiles(_vaultId: string, subDir?: string): Promise<VaultFileEntry[]> {
    return invoke<VaultFileEntry[]>('list_project_files', { subDir: subDir ?? null })
  }

  async readFile(_vaultId: string, relPath: string): Promise<string> {
    return invoke<string>('read_file', { path: relPath })
  }

  async writeFile(_vaultId: string, relPath: string, content: string): Promise<void> {
    return invoke<void>('write_file', { path: relPath, content })
  }

  async exists(_vaultId: string, relPath: string): Promise<boolean> {
    return invoke<boolean>('path_exists', { path: relPath })
  }

  async createDir(_vaultId: string, relPath: string): Promise<void> {
    return invoke<void>('create_dir', { path: relPath })
  }

  async deletePath(_vaultId: string, relPath: string): Promise<void> {
    return invoke<void>('delete_path', { path: relPath })
  }

  async renamePath(_vaultId: string, from: string, to: string): Promise<void> {
    return invoke<void>('rename_path', { from, to })
  }

  async writeBinaryFile(_vaultId: string, relPath: string, bytes: Uint8Array): Promise<void> {
    return invoke<void>('write_binary_file', { path: relPath, bytes: Array.from(bytes) })
  }

  async gitStatus(): Promise<GitStatusInfo> {
    return invoke<GitStatusInfo>('git_status')
  }

  async gitInit(): Promise<string> {
    return invoke<string>('git_init')
  }

  async gitCommitBackup(message: string): Promise<string> {
    return invoke<string>('git_commit_backup', { message })
  }
}

const tauriBackend = new TauriVaultBackend()
const browserBackend = new BrowserVaultBackend()

function activeBackend() {
  return isTauriRuntime() ? tauriBackend : browserBackend
}

export const vaultIO = {
  isTauri: isTauriRuntime,
  setActiveVault: (path: string) => activeBackend().setActiveVault(path),
  listFiles: (vaultId: string) => activeBackend().listFiles(vaultId),
  readFile: (vaultId: string, relPath: string) => activeBackend().readFile(vaultId, relPath),
  writeFile: (vaultId: string, relPath: string, content: string) =>
    activeBackend().writeFile(vaultId, relPath, content),
  exists: (vaultId: string, relPath: string) => activeBackend().exists(vaultId, relPath),
  createDir: (vaultId: string, relPath: string) => activeBackend().createDir(vaultId, relPath),
  deletePath: (vaultId: string, relPath: string) => activeBackend().deletePath(vaultId, relPath),
  renamePath: (vaultId: string, from: string, to: string) =>
    activeBackend().renamePath(vaultId, from, to),
  writeBinaryFile: (vaultId: string, relPath: string, bytes: Uint8Array) =>
    activeBackend().writeBinaryFile(vaultId, relPath, bytes),
  gitStatus: () => activeBackend().gitStatus(),
  gitInit: () => activeBackend().gitInit(),
  gitCommitBackup: (msg: string) => activeBackend().gitCommitBackup(msg),
}

export async function pickVaultFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null
  const selected = await open({
    directory: true,
    multiple: false,
    title: 'Open Cinnabar Novel Folder',
  })
  return typeof selected === 'string' ? selected : null
}

export async function saveExportBlob(
  filename: string,
  content: Blob | string,
  mimeType: string,
): Promise<boolean> {
  const blob = typeof content === 'string' ? new Blob([content], { type: mimeType }) : content

  if (isTauriRuntime()) {
    const ext = filename.split('.').pop() || 'txt'
    const target = await save({
      defaultPath: filename,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    })
    if (!target) return false
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
