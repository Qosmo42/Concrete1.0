import { Component, type ReactNode } from 'react'

const hasWebGL = () => {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

interface State {
  error: boolean
}

/** Si el 3D falla o el equipo no soporta WebGL, muestra una alternativa en vez de una pantalla en blanco. */
export class CanvasBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, State> {
  state: State = { error: !hasWebGL() }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      this.props.fallback ?? (
        <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <div className="glass max-w-sm rounded-3xl p-6">
            <div className="relative z-[2] grid gap-2">
              <p className="display text-2xl">Sin vista 3D</p>
              <p className="text-sm text-ink/70">
                Tu navegador o equipo no pudo abrir el visor 3D. Prueba con Chrome o Edge actualizados, o activa la aceleración por hardware. Puedes seguir armando tu pedido.
              </p>
              <button type="button" className="mt-2 text-sm font-semibold underline" onClick={() => location.reload()}>
                Volver a intentar
              </button>
            </div>
          </div>
        </div>
      )
    )
  }
}
