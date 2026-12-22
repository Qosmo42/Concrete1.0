import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Modern Travel ErrorBoundary caught:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f7d9c6] px-6 text-[#1d1a1c]">
          <div className="max-w-md w-full rounded-3xl bg-white/95 p-8 text-center shadow-xl">
            <h1 className="font-display text-[32px] leading-tight">Something went wrong</h1>
            <p className="mt-3 text-[14.5px] text-[#5c5156] leading-relaxed">
              Modern Travel ran into an unexpected issue. Please refresh the page to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-6 py-2.5 rounded-full bg-[#1d1a1c] text-white text-[14px] font-medium hover:opacity-90 transition-opacity"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
