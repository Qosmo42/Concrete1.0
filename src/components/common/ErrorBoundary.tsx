import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred while loading CremaStamp.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('CremaStamp runtime error:', error, info.componentStack);
  }

  private handleReload = () => {
    try {
      window.location.reload();
    } catch {
      window.location.href = '/';
    }
  };

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#FAF6F0] text-[#2C1E16] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E8DFD3] rounded-2xl p-7 text-center shadow-sm space-y-4">
          <img
            src="/assets/aistudio/Gemini_Generated_Image_73z6cg73z6cg73z6_feb8d050.png"
            alt="CremaStamp"
            className="h-14 w-auto mx-auto rounded-xl border border-[#E8DFD3] object-cover"
          />
          <h1 className="font-display text-2xl font-semibold text-[#2C1E16]">
            Something went wrong
          </h1>
          <p className="text-sm text-[#6B472E] leading-relaxed">
            CremaStamp ran into an issue while loading this page. Your cafe data and Firebase
            records are completely safe.
          </p>
          {this.state.message && (
            <p className="text-xs font-mono bg-[#FAF6F0] border border-[#E8DFD3] rounded-xl px-3 py-2 text-[#8B654B] break-words">
              {this.state.message}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-sm font-semibold hover:bg-[#2C1E16] cursor-pointer"
            >
              Reload Page
            </button>
            <button
              type="button"
              onClick={this.handleReset}
              className="px-4 py-2.5 rounded-xl border border-[#E8DFD3] text-sm font-semibold text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
