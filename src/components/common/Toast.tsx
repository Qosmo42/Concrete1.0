import React, { useEffect, useRef } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { initSoundUnlockListeners, playNotificationSound } from '../../lib/sound';

export interface ToastMessage {
  id: string;
  text: string;
  type?: 'success' | 'error' | 'info';
  actionLabel?: string;
  actionHref?: string;
  silent?: boolean;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  const onDismissRef = useRef(onDismiss);
  const lastPlayedIdRef = useRef<string | null>(null);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    initSoundUnlockListeners();
  }, []);

  useEffect(() => {
    if (!toast) return;
    if (!toast.silent && lastPlayedIdRef.current !== toast.id) {
      lastPlayedIdRef.current = toast.id;
      playNotificationSound(
        toast.type === 'error' ? 'error' : toast.type === 'success' ? 'success' : 'info'
      );
    }
    const timer = window.setTimeout(
      () => onDismissRef.current(),
      toast.actionHref ? 7000 : 4500
    );
    return () => window.clearTimeout(timer);
    // Only restart sound/timer when a genuinely new toast ID arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast?.id]);

  if (!toast) return null;

  const isError = toast.type === 'error';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-md no-print"
    >
      <div
        className={`flex items-start gap-3 px-4 py-3.5 rounded-xl shadow-lg border ${
          isError
            ? 'bg-[#FFF5F5] border-[#E7B8B2] text-[#7D2419]'
            : 'bg-[#2C1E16] border-[#4A2E1B] text-[#FAF6F0]'
        }`}
      >
        {isError ? (
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#B4382A]" />
        ) : (
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#5FBD8B]" />
        )}
        <div className="flex-1 text-sm leading-snug">
          <p className="font-medium">{toast.text}</p>
          {toast.actionHref && toast.actionLabel && (
            <a
              href={toast.actionHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block mt-1.5 text-xs font-semibold underline underline-offset-2 text-[#A7E6C4] hover:text-white"
            >
              {toast.actionLabel}
            </a>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close notification"
          className="p-1 rounded-md opacity-70 hover:opacity-100 transition-opacity"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
