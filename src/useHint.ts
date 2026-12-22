import { useEffect, useState } from 'react'

/** 吹き出しを出しておく時間 */
const SHOW_MS = 4000
/** 消えるアニメーションの長さ。CSSの --hint-out に渡す */
export const HINT_OUT_MS = 700

type Phase = 'hidden' | 'shown' | 'leaving'

/**
 * しばらく出して、ゆっくり消える吹き出し。
 * ready になるまでは出すのを待ち、表示時間もそこから数える
 */
export function useHint(ready: boolean) {
  const [phase, setPhase] = useState<Phase>('hidden')
  const visible = phase === 'leaving' || (phase === 'shown' && ready)

  useEffect(() => {
    if (!visible) return
    const timer =
      phase === 'shown'
        ? setTimeout(() => setPhase('leaving'), SHOW_MS)
        : setTimeout(() => setPhase('hidden'), HINT_OUT_MS)
    return () => clearTimeout(timer)
  }, [phase, visible])

  return {
    phase: visible ? phase : 'hidden',
    show: () => setPhase('shown'),
    /** 見えていればゆっくり消し、まだ出ていなければ取りやめる */
    dismiss: () =>
      setPhase((prev) => (prev === 'shown' && ready ? 'leaving' : 'hidden')),
    /** アニメーションなしですぐ消す */
    clear: () => setPhase('hidden'),
  }
}
