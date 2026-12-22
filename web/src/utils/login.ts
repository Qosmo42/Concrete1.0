const LOGIN_NEXT_KEY = "cast-login-next";

function sanitizeLocalPath(value: string | null | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "";
  }
  return trimmed;
}

export function rememberLoginNext(path: string): void {
  const safe = sanitizeLocalPath(path);
  try {
    if (safe) {
      window.sessionStorage.setItem(LOGIN_NEXT_KEY, safe);
    } else {
      window.sessionStorage.removeItem(LOGIN_NEXT_KEY);
    }
  } catch {}
}

export function clearLoginNext(): void {
  try {
    window.sessionStorage.removeItem(LOGIN_NEXT_KEY);
  } catch {}
}

export function resolveLoginNext(paramNext: string | null): string {
  const fromParam = sanitizeLocalPath(paramNext);
  if (fromParam) return fromParam;
  try {
    return sanitizeLocalPath(window.sessionStorage.getItem(LOGIN_NEXT_KEY));
  } catch {
    return "";
  }
}
