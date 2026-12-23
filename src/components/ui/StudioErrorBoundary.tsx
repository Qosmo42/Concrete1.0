import React from 'react'

interface Props {
  viewName: string
  children: React.ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class StudioErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    }
  }

  componentDidUpdate(prevProps: Props): void {
    if (prevProps.viewName !== this.props.viewName && this.state.hasError) {
      this.setState({ hasError: false, message: '' })
    }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2rem',
          }}
        >
          <div
            style={{
              maxWidth: 460,
              background: 'var(--color-surface)',
              border: '1px solid var(--color-crimson)',
              borderRadius: 10,
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <strong style={{ fontSize: 15, color: 'var(--color-cinnabar)' }}>
              {this.props.viewName} encountered an error
            </strong>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--color-ink-muted)', lineHeight: 1.5 }}>
              Your vault files are safe on disk. Details: <code>{this.state.message || 'Unknown error'}</code>
            </p>
            <button
              type="button"
              className="btn-cinnabar"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              Retry View
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
