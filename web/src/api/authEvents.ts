export const UNAUTHORIZED_EVENT = "cast:unauthorized";
export const RAW_RESPONSE_ERROR_EVENT = "cast:raw-response-error";

export function dispatchUnauthorized(): void {
  window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
}

export function dispatchRawResponseError(raw: unknown): void {
  const detail =
    typeof raw === "string"
      ? raw
      : raw == null
        ? "响应为空"
        : JSON.stringify(raw, null, 2);
  window.dispatchEvent(new CustomEvent(RAW_RESPONSE_ERROR_EVENT, { detail }));
}
