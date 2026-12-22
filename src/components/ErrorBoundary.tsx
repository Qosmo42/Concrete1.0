import { Component, type ReactNode } from 'react'

interface Props { children: ReactNode; onError: (msg: string) => void }
interface S { failed: boolean }

/** Catches loader failures (bad/corrupt GLB) so the whole app never goes blank. */
export class ErrorBoundary extends Component<Props, S> {
  state: S = { failed: false }
  static getDerivedStateFromError(): S { return { failed: true } }
  componentDidCatch(err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    this.props.onError(`Could not read this model. ${msg}`)
  }
  render() { return this.state.failed ? null : this.props.children }
}
