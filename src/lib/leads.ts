export interface Preorder {
  id: string
  createdAt: string
  name: string
  phone: string
  city: string
  size: string
  kind: 'reserva' | 'prueba'
  total: number
  config: Record<string, string | number>
}

const KEY = 'chukito-cycles-preordenes'

export const preorders = {
  list(): Preorder[] {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? '[]')
    } catch {
      return []
    }
  },
  add(p: Omit<Preorder, 'id' | 'createdAt'>) {
    const full: Preorder = { ...p, id: `AE08-${Date.now().toString(36).toUpperCase()}`, createdAt: new Date().toISOString() }
    try {
      localStorage.setItem(KEY, JSON.stringify([full, ...preorders.list()]))
    } catch {
      /* sin almacenamiento */
    }
    return full
  },
}

/** Unidades vendidas de muestra más las reservas hechas en este navegador. */
export const SOLD_SAMPLE = 63
