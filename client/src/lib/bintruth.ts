import type { ApiError, Attributes, Classification, Comparison, Decision, Municipality } from "../../../shared/bintruth";
export async function api<T>(path: string, options?: RequestInit, timeout = 20_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`/api${path}`, { ...options, signal: controller.signal, headers: options?.body instanceof FormData ? options?.headers : { "Content-Type": "application/json", ...options?.headers } });
    const body = await response.json().catch(() => ({ detail: "The server returned an unreadable response." })) as T & ApiError;
    if (!response.ok) throw new Error(body.detail ?? "The request could not finish. Please try again.");
    return body;
  } catch (error) {
    if ((error as Error).name === "AbortError") throw new Error("The check took too long. Try again, or choose the item manually.");
    if (error instanceof TypeError) throw new Error("No connection. Check your internet and try again.");
    throw error;
  } finally { clearTimeout(timer); }
}
export function classify(photo: Blob) {
  const body = new FormData();
  body.append("file", photo, "photo.jpg");
  return api<Classification & { suggested_attributes: Attributes }>("/classify", { method: "POST", body });
}
export function decideCity(city: string, item: string, attributes: Attributes) {
  return api<Decision>("/decide", { method: "POST", body: JSON.stringify({ municipality: city, item, attributes }) });
}
export function compareCities(item: string, attributes: Attributes) {
  const query = new URLSearchParams({ item });
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null) query.set(key, String(value));
  }
  return api<Comparison[]>(`/compare?${query}`);
}
export function getMunicipalities() { return api<Municipality[]>("/municipalities"); }
export function getHealth() {
  return api<{ ok: boolean; model_version: string; simulation: boolean; rules_verified: boolean; repository_url: string; feedback_url: string }>("/health", {}, 10_000);
}
export async function preparePhoto(file: Blob): Promise<Blob> {
  if (file.size > 6 * 1024 * 1024) throw new Error("Photo is too large. The limit is 6 MB.");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Please choose a JPEG, PNG or WebP image.");
  // Preserve the original bytes for the seven generated examples (each is small).
  if (file.size < 1_500_000) return file;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error("We could not read this image. Try another photo."); }
  try {
    const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo preparation is unavailable. Try another photo.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Photo preparation failed. Try another photo.")), "image/jpeg", 0.9));
  } finally { bitmap.close(); }
}
export function sourceUrl(url?: string) {
  return url && /^https:\/\//.test(url) ? url : undefined;
}
