import { story } from '@/catalog/bike'
import { useBike } from '@/store/bike'
import { GlassButton } from '@/ui/glass'
import { IconClose } from '@/ui/icons'
import { useEffect } from 'react'
import { goTo } from '@/lib/scroll'

/** Barra del modo inspección: la bici se gira con el dedo o el mouse. */
export function InspectBar() {
  const setInspect = useBike((s) => s.setInspect)
  const setStage = useBike((s) => s.setStage)
  const stage = useBike((s) => s.stage)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setInspect(false)
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [setInspect])
  return (
    <div className="fixed inset-x-0 bottom-5 z-40 flex justify-center px-3">
      <div role="toolbar" aria-label="Explorar en 3D" className="glass refract flex max-w-full items-center gap-1 overflow-x-auto rounded-full p-1.5">
        <p className="relative z-[2] px-3 text-xs font-semibold text-ink/70 max-sm:hidden">Arrastra para girar, pellizca para acercar</p>
        {story.map((s) => (
          <GlassButton key={s.id} size="sm" variant={stage === s.id ? 'ink' : 'clear'} className="relative z-[2]" onClick={() => { setInspect(false); setStage(s.id); requestAnimationFrame(() => goTo(`#${s.id}`)) }}>{s.title}</GlassButton>
        ))}
        <GlassButton size="icon-sm" variant="ink" aria-label="Salir del modo 3D" className="relative z-[2]" onClick={() => setInspect(false)}><IconClose width={18} height={18} /></GlassButton>
      </div>
    </div>
  )
}
