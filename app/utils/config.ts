// app/utils/config.ts
const backendUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
export const mapApikey = process.env.NEXT_PUBLIC_NESHAN_MAP_API_KEY
export const mapServiceApiKey = process.env.NEXT_PUBLIC_NESHAN_SERVICE_API_KEY

export const baseUrl = backendUrl;

export function safeJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// نام کوکی‌ها
export const ACCESS_COOKIE = "access_token";
export const REFRESH_COOKIE = "refresh_token";
export const USER_COOKIE = "user_data";

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("98")) return "0" + digits.slice(2);
  if (digits.startsWith("9") && digits.length === 10) return "0" + digits;
  return digits;
}

export function isValidIranPhone(phone: string): boolean {
  return /^09\d{9}$/.test(normalizePhone(phone));
}
