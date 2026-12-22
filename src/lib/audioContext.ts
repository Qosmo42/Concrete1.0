/** Cross-browser AudioContext constructor (webkit prefix on older Safari). */
export function resolveAudioContext(): typeof AudioContext | undefined {
  if (typeof window.AudioContext !== 'undefined') return window.AudioContext
  return (window as unknown as { webkitAudioContext?: typeof AudioContext })
    .webkitAudioContext
}
