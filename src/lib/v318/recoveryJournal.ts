import { idbDelete, idbGet, idbListKeys, idbSet } from '../v2/indexedDb'

const RECOVERY_PREFIX = 'cinnabar_recovery_v318::'

export interface RecoveryEntry {
  scenePath: string
  content: string
  updatedAt: string
}

export async function writeRecoveryEntry(scenePath: string, content: string): Promise<void> {
  const entry: RecoveryEntry = {
    scenePath,
    content,
    updatedAt: new Date().toISOString(),
  }
  try {
    await idbSet(RECOVERY_PREFIX + scenePath, JSON.stringify(entry))
  } catch {
    // ignore storage failures
  }
}

export async function readRecoveryEntry(scenePath: string): Promise<RecoveryEntry | null> {
  try {
    const raw = await idbGet(RECOVERY_PREFIX + scenePath)
    return raw ? (JSON.parse(raw) as RecoveryEntry) : null
  } catch {
    return null
  }
}

export async function clearRecoveryEntry(scenePath: string): Promise<void> {
  try {
    await idbDelete(RECOVERY_PREFIX + scenePath)
  } catch {
    // ignore
  }
}

export async function listRecoveryEntries(): Promise<RecoveryEntry[]> {
  try {
    const keys = await idbListKeys(RECOVERY_PREFIX)
    const out: RecoveryEntry[] = []
    for (const k of keys) {
      const raw = await idbGet(k)
      if (raw) out.push(JSON.parse(raw) as RecoveryEntry)
    }
    return out
  } catch {
    return []
  }
}
