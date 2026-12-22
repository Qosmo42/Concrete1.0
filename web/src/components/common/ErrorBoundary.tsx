import { Component, type ErrorInfo, type ReactNode } from "react";
import { errorMessage } from "@/api/errors";
import { Button } from "@/components/ui/button";

interface ErrorState {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorState> {
  override state: ErrorState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorState {
    return {
      error: error instanceof Error ? error : new Error(errorMessage(error)),
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <main className="center-page">
          <h1 className="text-xl font-semibold">页面暂时无法显示</h1>
          <pre className="page-error-message" role="alert">
            {errorMessage(this.state.error)}
          </pre>
          <p className="text-sm text-muted">
            刷新页面后可继续使用，若问题持续请联系管理员。
          </p>
          <Button onClick={() => window.location.reload()}>刷新页面</Button>
        </main>
      );
    }
    return this.props.children;
  }
}
