import React from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

/**
 * Shows a minimal Install button only when the browser exposes the native install prompt
 * (e.g. Chrome on Android) and hides automatically once installed.
 */
export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  if (isInstalled || !isInstallable) return null;

  return (
    <button
      type="button"
      onClick={install}
      aria-label="Install DWM Hesab app"
      className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
    >
      <Download className="w-3.5 h-3.5" aria-hidden="true" />
      Install
    </button>
  );
};
