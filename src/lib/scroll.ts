import type Lenis from 'lenis'

export const lenisRef: { current: Lenis | null } = { current: null }

export const goTo = (href: string) => {
  const el = document.querySelector<HTMLElement>(href)
  if (!el) return
  if (lenisRef.current) lenisRef.current.scrollTo(el, { offset: -20, duration: 1.4 })
  else el.scrollIntoView({ behavior: 'smooth' })
}
