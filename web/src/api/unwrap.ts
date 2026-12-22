import type { ApiResponse } from "@/types/api";
import { dispatchUnauthorized } from "./authEvents";
import { ApiError, RawResponseError } from "./errors";

export interface UnwrapOptions {
  auth?: boolean;
}

export function unwrapResp<T>(resp: unknown, { auth = true }: UnwrapOptions = {}): T {
  if (resp == null || typeof resp !== "object" || !("code" in resp)) {
    throw new RawResponseError(resp);
  }
  const apiResp = resp as ApiResponse<T>;
  if (apiResp.code === 200) {
    return apiResp.data as T;
  }
  if (auth && apiResp.code === 401) {
    dispatchUnauthorized();
  }
  throw new ApiError(apiResp.code, apiResp.message || "请求失败");
}
