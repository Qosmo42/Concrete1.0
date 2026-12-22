import JianpuEditor from './JianpuEditor.js'
import { useEffect, useRef, type ComponentProps } from 'react'
import { studioUsage, type StudioUsage } from './licensing.js'
export { verifyLicense, studioUsage, type StudioUsage, type StudioLicense } from './licensing.js'

export type StudioProps = Omit<ComponentProps<typeof JianpuEditor>, 'variant'> & {
  productId?: string
  onUsage?: (event: StudioUsage) => void | Promise<void>
}

export function Studio({ productId, onUsage, ...props }: StudioProps) {
  const reported = useRef<string | null>(null)
  useEffect(() => {
    if (!productId || !onUsage) return
    const report = () => {
      if (document.visibilityState !== 'visible') return
      const event = studioUsage(productId, location.hostname)
      const key = JSON.stringify(event)
      if (reported.current === key) return
      reported.current = key
      Promise.resolve()
        .then(() => onUsage(event))
        .catch(() => {
          if (reported.current === key) reported.current = null
        })
    }
    report()
    document.addEventListener('visibilitychange', report)
    window.addEventListener('focus', report)
    return () => {
      document.removeEventListener('visibilitychange', report)
      window.removeEventListener('focus', report)
    }
  }, [productId, onUsage])
  return <JianpuEditor {...props} variant="studio" />
}
export { PLAYBACK_INSTRUMENTS } from './audio.js'
export { RHYTHM_TEMPLATES, GUITAR_RHYTHM_TEMPLATES, type RhythmTemplate } from './rhythmTemplates.js'
export default Studio
