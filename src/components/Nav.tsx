import { useEffect, useState } from 'react'
import { Wordmark } from '@/ui/Wordmark'
import { GlassButton } from '@/ui/glass'
import { IconCube, IconMoon, IconSun } from '@/ui/icons'
import { useBike } from '@/store/bike'
import { goTo } from '@/lib/scroll'

const links = [
  { href: '#cockpit', label: 'Historia' },
  { href: '#gama', label: 'Gama' },
  { href: '#configurar', label: 'Configurar' },
  { href: '#ficha', label: 'Ficha' },
]

export function Nav() {
  const theme = useBike((s) => s.theme)
  const toggleTheme = useBike((s) => s.toggleTheme)
  const setInspect = useBike((s) => s.setInspect)
  const unbox = useBike((s) => s.unbox)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    const on = () => setProgress(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight))
    addEventListener('scroll', on, { passive: true })
    return () => removeEventListener('scroll', on)
  }, [])

  return (
    <header className="fixed inset-x-0 top-0 z-30 px-3 pt-3 sm:px-5">
      <nav aria-label="Principal" className="glass refract mx-auto flex h-14 max-w-6xl items-center gap-2 rounded-full pl-5 pr-2">
        <a href="#inicio" onClick={(e) => { e.preventDefault(); goTo('#inicio') }} className="relative z-[2] flex items-baseline gap-1.5 text-lg" aria-label="CHUKITO Cycles, inicio">
          <Wordmark /> <span className="text-sm font-bold">Cycles</span>
        </a>
        <ul className="relative z-[2] mx-auto flex gap-1 max-md:hidden">
          {links.map((l) => (
            <li key={l.href}>
              <a href={l.href} onClick={(e) => { e.preventDefault(); goTo(l.href) }} className="rounded-full px-4 py-2 text-sm font-semibold hover:bg-ink/5">{l.label}</a>
            </li>
          ))}
        </ul>
        <div className="relative z-[2] ml-auto flex items-center gap-1.5 md:ml-0">
          <GlassButton variant="clear" size="icon" aria-label={theme === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} onClick={toggleTheme}>
            {theme === 'oscuro' ? <IconSun /> : <IconMoon />}
          </GlassButton>
          <GlassButton variant="clear" size="icon" aria-label="Explorar la bici en 3D" onClick={() => { unbox(); setInspect(true) }}>
            <IconCube />
          </GlassButton>
          <GlassButton variant="ink" size="sm" onClick={() => goTo('#reservar')}>Reservar</GlassButton>
        </div>
      </nav>
      <div aria-hidden="true" className="mx-auto mt-1.5 h-[3px] max-w-6xl overflow-hidden rounded-full">
        <div className="h-full origin-left bg-magenta" style={{ transform: `scaleX(${progress})` }} />
      </div>
    </header>
  )
}
