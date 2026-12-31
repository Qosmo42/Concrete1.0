/**
 * Pure Electron security policy helpers so every boundary rule can be verified
 * directly by unit tests without requiring a live Chromium GUI runner.
 */

export function isExplicitDevMode(env: Record<string, string | undefined> = process.env): boolean {
  return env.OPENSKY_DEV_MODE === "1";
}

export function isTrustedNavigationUrl(targetUrl: string, trustedOrigin: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    return parsed.origin === trustedOrigin;
  } catch {
    return false;
  }
}

export function isAllowedExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    // Strict HTTPS only — rejects http:, file:, javascript:, data:, smb:, custom schemes
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export interface IpcSenderCheckInput {
  hasMainWindow: boolean;
  isSameWebContents: boolean;
  isMainFrame: boolean;
  senderFrameUrl: string | undefined;
  trustedOrigin: string;
}

export function isAuthorizedIpcSender(input: IpcSenderCheckInput): boolean {
  if (!input.hasMainWindow || !input.isSameWebContents || !input.isMainFrame) {
    return false;
  }
  if (!input.senderFrameUrl) return false;
  return isTrustedNavigationUrl(input.senderFrameUrl, input.trustedOrigin);
}

const ALLOWED_ELECTRON_PERMISSIONS = new Set(["media", "audioCapture"]);

export function isAllowedElectronPermission(
  permission: string,
  originOrUrl: string | undefined,
  trustedOrigin: string,
): boolean {
  if (!ALLOWED_ELECTRON_PERMISSIONS.has(permission)) return false;
  if (!originOrUrl) return false;
  return isTrustedNavigationUrl(originOrUrl, trustedOrigin);
}
