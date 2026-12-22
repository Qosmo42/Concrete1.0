import { Github, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, ApiError } from '../lib/api';

interface GitHubConnectButtonProps {
  purpose: 'login' | 'connect';
  label?: string;
  variant?: 'primary' | 'secondary' | 'dark';
  fullWidth?: boolean;
  onSuccess: () => void;
  onSetupRequired?: (callbackUrl: string, message: string) => void;
}

export function GitHubConnectButton({
  purpose,
  label = 'Continue with GitHub',
  variant = 'dark',
  fullWidth = false,
  onSuccess,
  onSetupRequired,
}: GitHubConnectButtonProps) {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Strict exact same-origin check (never trust wildcard *.run.app)
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        onSuccess();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(String(event.data?.error || 'GitHub authorization failed.'));
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPolling();
    };
  }, [onSuccess]);

  const handleClick = async () => {
    setError(null);
    setConnecting(true);
    try {
      const { url } = await apiFetch<{ url: string }>(`/api/auth/url?purpose=${purpose}`);
      const popup = window.open(url, 'deployflow_github_oauth', 'width=600,height=720');
      if (!popup) {
        setConnecting(false);
        setError('Please allow popups for this site to authorize with GitHub.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const st = await apiFetch<{ connected: boolean; authenticated: boolean }>('/api/auth/status');
          if ((purpose === 'connect' && st.connected) || (purpose === 'login' && st.authenticated)) {
            onSuccess();
          }
        } catch {
          // Ignore transient check errors
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      if (err instanceof ApiError && err.setupRequired) {
        const callbackUrl = `${window.location.origin}/auth/callback`;
        if (onSetupRequired) {
          onSetupRequired(callbackUrl, err.message);
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Unable to start GitHub OAuth flow.');
    }
  };

  const styles =
    variant === 'primary'
      ? 'bg-blue-600 text-white hover:bg-blue-700 border border-blue-600'
      : variant === 'secondary'
        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
        : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white border border-slate-900 dark:border-slate-100';

  return (
    <div className={fullWidth ? 'w-full' : 'inline-block'}>
      <button
        type="button"
        onClick={handleClick}
        disabled={connecting}
        className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 cursor-pointer ${fullWidth ? 'w-full' : ''} ${styles}`}
      >
        {connecting ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Github className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{connecting ? 'Connecting GitHub...' : label}</span>
      </button>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
