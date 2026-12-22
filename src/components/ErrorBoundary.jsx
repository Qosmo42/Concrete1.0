import { Component } from 'react'
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react'

const STORAGE_KEY = 'botica_state_v1'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Error no controlado en la aplicación:', error, info)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleReset = () => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch { /* almacenamiento bloqueado */ }
    window.location.assign('/login')
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="grid min-h-screen place-items-center bg-page p-6">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-6 text-center shadow-card">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#fdecec] text-danger">
            <AlertTriangle size={22} aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-ink">No pudimos cargar esta vista</h1>
          <p className="mt-2 text-sm text-muted">
            Ocurrió un error inesperado. Puedes recargar la página o restablecer los datos de demostración.
          </p>
          {error.message && (
            <p className="mt-3 rounded-lg bg-[#f7f9fc] p-3 text-left text-[11px] text-muted">
              {error.message}
            </p>
          )}
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs font-bold text-white transition hover:bg-primary-dark"
              onClick={this.handleReload}
            >
              <RefreshCw size={14} aria-hidden="true" /> Recargar página
            </button>
            <button
              type="button"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-line bg-white px-4 text-xs font-bold text-ink transition hover:bg-[#f6f8fd]"
              onClick={this.handleReset}
            >
              <RotateCcw size={14} aria-hidden="true" /> Restablecer datos de demostración
            </button>
          </div>
        </div>
      </div>
    )
  }
}
