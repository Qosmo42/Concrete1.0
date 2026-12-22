/** Analítica propia y liviana: vistas y tiempo por sección, guardado en este navegador. */
const KEY = 'chukito-cycles-analitica'

export interface SectionStat {
  views: number
  ms: number
}

const read = (): Record<string, SectionStat> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

export const analytics = {
  read,
  track(id: string, ms: number, view: boolean) {
    const all = read()
    const s = all[id] ?? { views: 0, ms: 0 }
    all[id] = { views: s.views + (view ? 1 : 0), ms: s.ms + ms }
    try {
      localStorage.setItem(KEY, JSON.stringify(all))
    } catch {
      /* sin almacenamiento */
    }
  },
  reset() {
    try {
      localStorage.removeItem(KEY)
    } catch {
      /* sin almacenamiento */
    }
  },
}

/** Observa las secciones visibles y suma su tiempo en pantalla. */
export function watchSections(ids: string[]) {
  const since = new Map<string, number>()
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const id = e.target.id
        if (e.isIntersecting) {
          since.set(id, performance.now())
          analytics.track(id, 0, true)
        } else if (since.has(id)) {
          analytics.track(id, performance.now() - since.get(id)!, false)
          since.delete(id)
        }
      }
    },
    { threshold: 0.4 },
  )
  ids.forEach((id) => {
    const el = document.getElementById(id)
    if (el) io.observe(el)
  })
  return () => io.disconnect()
}
