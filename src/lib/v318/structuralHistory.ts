import { create } from 'zustand'

export interface StructuralCommand {
  label: string
  undo: () => void | Promise<void>
  redo: () => void | Promise<void>
}

const MAX_STACK = 50

interface StructuralHistoryStore {
  past: StructuralCommand[]
  future: StructuralCommand[]
  push: (cmd: StructuralCommand) => void
  undo: () => Promise<string | null>
  redo: () => Promise<string | null>
  clear: () => void
}

export const useStructuralHistory = create<StructuralHistoryStore>((set, get) => ({
  past: [],
  future: [],

  push: (cmd) =>
    set((s) => ({
      past: [...s.past.slice(-(MAX_STACK - 1)), cmd],
      future: [],
    })),

  undo: async () => {
    const { past, future } = get()
    if (past.length === 0) return null
    const cmd = past[past.length - 1]
    set({ past: past.slice(0, -1), future: [cmd, ...future] })
    await cmd.undo()
    return cmd.label
  },

  redo: async () => {
    const { past, future } = get()
    if (future.length === 0) return null
    const cmd = future[0]
    set({ past: [...past, cmd], future: future.slice(1) })
    await cmd.redo()
    return cmd.label
  },

  clear: () => set({ past: [], future: [] }),
}))
