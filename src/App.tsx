import { lazy, Suspense, useEffect, useState } from 'react'
import Lenis from 'lenis'
import { lenisRef } from '@/lib/scroll'
import { CanvasBoundary } from '@/components/CanvasBoundary'
import { Nav } from '@/components/Nav'
import { Hero, StoryBlock, Gama, Configurator, Specs, Preorder, Footer } from '@/components/Sections'
import { InspectBar } from '@/components/InspectBar'
import { story } from '@/catalog/bike'
import { useBike } from '@/store/bike'
import { watchSections } from '@/lib/analytics'
import { LiquidFilter } from '@/ui/glass'
import { Toaster } from '@/ui/Toast'

const Scene = lazy(() => import('@/three/Scene').then((m) => ({ default: m.Scene })))
const Panel = lazy(() => import('@/components/Panel'))


export default function App() {
  const theme = useBike((s) => s.theme)
  const inspect = useBike((s) => s.inspect)
  const [panel, setPanel] = useState(() => location.hash === '#panel')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'oscuro' ? '#0b0c0f' : '#E3E5E9')
  }, [theme])

  // panel interno en #panel
  useEffect(() => {
    const on = () => setPanel(location.hash === '#panel')
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  // scroll suave; se apaga si la persona pidió menos movimiento
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 })
    lenisRef.current = lenis
    let raf = 0
    const loop = (t: number) => {
      lenis.raf(t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      lenis.destroy()
      lenisRef.current = null
    }
  }, [])

  // en modo inspección la página no se mueve: se gira la bici
  useEffect(() => {
    if (inspect) lenisRef.current?.stop()
    else lenisRef.current?.start()
    document.documentElement.style.overflow = inspect ? 'hidden' : ''
  }, [inspect])

  // la sección visible decide el encuadre de la cámara
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>('[data-stage]')]
    const io = new IntersectionObserver(
      (entries) => {
        const best = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (!best) return
        const stage = best.target.getAttribute('data-stage')!
        const st = useBike.getState()
        if (stage !== 'caja' && !st.unboxed) st.unbox()
        st.setStage(stage === 'caja' && st.unboxed ? 'hero' : stage)
      },
      { threshold: [0.35, 0.6] },
    )
    els.forEach((el) => io.observe(el))
    const stop = watchSections(['inicio', ...story.map((s) => s.id), 'gama', 'configurar', 'ficha', 'reservar'])
    return () => {
      io.disconnect()
      stop()
    }
  }, [])

  return (
    <>
      <LiquidFilter />
      <CanvasBoundary fallback={<div className="fixed inset-0 bg-studio" />}>
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </CanvasBoundary>
      <Nav />
      <main className={`relative z-10 transition-opacity duration-500 ${inspect ? 'pointer-events-none opacity-0' : ''}`} aria-hidden={inspect}>
        <Hero />
        {story.map((s, i) => (
          <StoryBlock key={s.id} section={s} index={i} />
        ))}
        <Gama />
        <Configurator />
        <Specs />
        <Preorder />
        <Footer />
      </main>
      {inspect && <InspectBar />}
      {panel && (
        <Suspense fallback={null}>
          <Panel onClose={() => { history.replaceState(null, '', location.pathname); setPanel(false) }} />
        </Suspense>
      )}
      <Toaster />
    </>
  )
}
