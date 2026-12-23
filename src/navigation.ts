import { HEIGHT, LEAVES } from './merkle.ts'

export const initialState = { leaf: 5, step: 0, playing: false }
export type State = typeof initialState
export type Action =
  | { type: 'select', leaf: number }
  | { type: 'jump', step: number }
  | { type: 'back' | 'next' | 'toggle' | 'pause' | 'reset' | 'tick' }

export function navigate(state: State, action: Action): State {
  const { leaf, step, playing } = state
  switch (action.type) {
    case 'select':
      if (!Number.isInteger(action.leaf) || action.leaf < 0 || action.leaf >= LEAVES) return state
      return { leaf: action.leaf, step: 0, playing: false }
    case 'reset':
      return { leaf, step: 0, playing: false }
    case 'back':
      return { leaf, step: Math.max(0, step - 1), playing: false }
    case 'next':
      return { leaf, step: Math.min(HEIGHT, step + 1), playing: false }
    case 'jump':
      if (!Number.isInteger(action.step) || action.step < 0 || action.step > HEIGHT) return state
      return { leaf, step: action.step, playing: false }
    case 'toggle':
      return { leaf, step: step === HEIGHT ? 0 : step, playing: !playing }
    case 'pause':
      return playing ? { ...state, playing: false } : state
    case 'tick':
      if (!playing) return state
      return { leaf, step: step + 1, playing: step + 1 < HEIGHT }
  }
}
