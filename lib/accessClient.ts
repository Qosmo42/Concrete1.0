export const ACCESS_CODE_HEADER = "x-access-code";
export const ACCESS_CODE_STORAGE_KEY = "nihon.access-code";
export const ACCESS_ERROR_MESSAGE = "Kode salah atau sudah kedaluwarsa";

export function readStoredAccessCode(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(ACCESS_CODE_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function storeAccessCode(code: string): void {
  if (typeof window === "undefined") return;
  try {
    if (code) {
      window.sessionStorage.setItem(ACCESS_CODE_STORAGE_KEY, code);
    } else {
      window.sessionStorage.removeItem(ACCESS_CODE_STORAGE_KEY);
    }
  } catch {
    // sessionStorage bisa diblokir; abaikan
  }
}

export function accessHeaders(code: string): Record<string, string> {
  const value = code.trim();
  return value ? { [ACCESS_CODE_HEADER]: value } : {};
}
