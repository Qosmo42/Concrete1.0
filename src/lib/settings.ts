import { insert, update, useTable } from './db'

/** Configurações simples (chave/valor) compartilhadas entre os sócios. */
export function useSettings() {
  const { rows } = useTable('settings')
  const get = (key: string, fallback = 0) => {
    const r = rows.find((s) => s.key === key)
    return r ? Number(r.value) || 0 : fallback
  }
  const set = async (key: string, value: number) => {
    const r = rows.find((s) => s.key === key)
    if (r) await update('settings', r.id, { value: String(value) }, '')
    else await insert('settings', { key, value: String(value) })
  }
  return { get, set }
}
