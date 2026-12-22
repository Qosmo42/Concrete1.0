import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** 局部模式：只在卡片内展示错误，不影响整页 */
  compact?: boolean;
  fallbackTitle?: string;
}

interface State {
  error: Error | null;
}

/** 错误边界：防止局部组件异常导致整站白屏 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    if (this.props.compact) {
      return (
        <div role="alert" className="flex h-full min-h-[160px] flex-col items-center justify-center gap-2 text-center">
          <AlertTriangle className="h-5 w-5 text-warn" />
          <p className="text-sm text-fg">{this.props.fallbackTitle ?? '该模块加载失败'}</p>
          <button onClick={this.reset} className="text-xs text-primary hover:underline">
            重试
          </button>
        </div>
      );
    }

    return (
      <div role="alert" className="grid min-h-screen place-items-center bg-canvas p-6">
        <div className="bento max-w-md text-center">
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-warn" />
          <h1 className="text-lg font-semibold">页面出了点问题</h1>
          <p className="mt-2 text-sm text-muted">{error.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center gap-2 rounded-ctl bg-primary px-4 py-2 text-sm text-white"
          >
            <RotateCcw className="h-4 w-4" /> 重新加载
          </button>
        </div>
      </div>
    );
  }
}
