export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: string | null;
}

/**
 * Detects embedded WebViews (Instagram, Facebook, Threads, WeChat, LINE, TikTok)
 * where Google OAuth fails with `403 disallowed_useragent` and localStorage
 * is isolated from Safari / Chrome.
 */
export function detectInAppBrowser(userAgent?: string): InAppBrowserInfo {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  if (!ua) return { isInApp: false, appName: null };

  if (/Instagram/i.test(ua)) return { isInApp: true, appName: 'Instagram' };
  if (/Barcelona/i.test(ua)) return { isInApp: true, appName: 'Threads' };
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { isInApp: true, appName: 'Facebook' };
  if (/MicroMessenger/i.test(ua)) return { isInApp: true, appName: 'WeChat' };
  if (/\bLine\//i.test(ua)) return { isInApp: true, appName: 'LINE' };
  if (/BytedanceWebview|musical_ly|TikTok/i.test(ua)) return { isInApp: true, appName: 'TikTok' };

  return { isInApp: false, appName: null };
}
