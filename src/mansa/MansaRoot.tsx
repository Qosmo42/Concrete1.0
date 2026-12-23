import React, { Component, ErrorInfo, ReactNode, StrictMode } from "react";
import { getAppTheme, setAppTheme, THEME_CHANGE_EVENT } from "./utils/theme";

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
  errorInfo?: React.ErrorInfo;
}

class RootErrorBoundary extends React.Component<Props, State> {
  override state: State;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("Uncaught application error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  public override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#2A2929] text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md w-full p-8 rounded-2xl bg-[#0e1015] border border-white/10 space-y-4">
            <h2 className="text-xl font-bold tracking-tight">Une erreur est survenue</h2>
            <p className="text-sm text-white/60">
              L'application a rencontré un imprévu lors du chargement.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#00C805] text-black font-semibold text-sm hover:opacity-90 transition-opacity"
            >
              Recharger la page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function ViewportMetrics() {
  React.useEffect(() => {
    const root = document.documentElement;
    const updateViewportMetrics = () => {
      const viewport = window.visualViewport;
      const height = viewport?.height || window.innerHeight;
      const keyboardOffset = Math.max(0, window.innerHeight - height - (viewport?.offsetTop || 0));
      root.style.setProperty("--mansa-viewport-height", `${height}px`);
      root.style.setProperty("--mansa-keyboard-offset", `${keyboardOffset}px`);
    };

    updateViewportMetrics();
    window.addEventListener("resize", updateViewportMetrics, { passive: true });
    window.visualViewport?.addEventListener("resize", updateViewportMetrics, { passive: true });
    window.visualViewport?.addEventListener("scroll", updateViewportMetrics, { passive: true });
    return () => {
      window.removeEventListener("resize", updateViewportMetrics);
      window.visualViewport?.removeEventListener("resize", updateViewportMetrics);
      window.visualViewport?.removeEventListener("scroll", updateViewportMetrics);
    };
  }, []);

  return null;
}

function CopyFeedbackToast() {
  const [message, setMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    const handleCopySuccess = (event: Event) => {
      const text = String((event as CustomEvent<{ text?: string }>).detail?.text || "");
      setMessage(/^https?:\/\//i.test(text) ? "Lien copié" : "Copié dans le presse-papiers");
      window.setTimeout(() => setMessage(null), 2500);
    };

    window.addEventListener("mansa:copy-success", handleCopySuccess);
    return () => window.removeEventListener("mansa:copy-success", handleCopySuccess);
  }, []);

  React.useEffect(() => {
    const clipboard = navigator.clipboard;
    if (!clipboard?.writeText) return;

    const originalWriteText = clipboard.writeText.bind(clipboard);
    const trackedWriteText = async (text: string) => {
      const result = await originalWriteText(text);
      window.dispatchEvent(new CustomEvent("mansa:copy-success", { detail: { text } }));
      return result;
    };

    try {
      Object.defineProperty(clipboard, "writeText", {
        configurable: true,
        writable: true,
        value: trackedWriteText,
      });
    } catch {
      return;
    }

    return () => {
      try {
        Object.defineProperty(clipboard, "writeText", {
          configurable: true,
          writable: true,
          value: originalWriteText,
        });
      } catch {
        // The browser may expose a non-configurable clipboard method.
      }
    };
  }, []);

  if (!message) return null;

  return (
    <div className="mansa-copy-toast fixed bottom-6 right-6 z-[120] animate-in fade-in slide-in-from-bottom-3 duration-200 pointer-events-none">
      <div role="status" aria-live="polite" className="flex items-center gap-2.5 rounded-xl border px-4 py-3 shadow-2xl">
        <span className="mansa-copy-toast-icon">✓</span>
        <span className="text-sm font-semibold">{message}</span>
      </div>
    </div>
  );
}

export default function MansaRoot({ children }: { children: React.ReactNode }) {
  const [isDark, setIsDark] = React.useState(true);

  React.useEffect(() => {
    const applyTheme = (theme: "dark" | "light") => {
      const dark = theme === "dark";
      const background = dark ? "#0f1012" : "#ffffff";
      setIsDark(dark);
      document.documentElement.classList.toggle("dark", theme === "dark");
      document.documentElement.style.colorScheme = theme;
      document.documentElement.style.backgroundColor = background;
      document.body.style.backgroundColor = background;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", background);
    };
    applyTheme(getAppTheme());
    const handleThemeChange = (event: Event) => {
      const theme = (event as CustomEvent<"dark" | "light">).detail;
      applyTheme(theme === "light" ? "light" : "dark");
    };
    window.addEventListener(THEME_CHANGE_EVENT, handleThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, handleThemeChange);
  }, []);

  return (
    <RootErrorBoundary>
      <div
        className={`mansa-palette min-h-screen${isDark ? " mansa-dark" : " mansa-light"}`}
        style={{ minHeight: "100dvh", backgroundColor: isDark ? "#0f1012" : "#ffffff" }}
      >
        <ViewportMetrics />
        {children}
        <CopyFeedbackToast />
      </div>
    </RootErrorBoundary>
  );
}
