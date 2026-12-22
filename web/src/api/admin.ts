import { apiUrl, requestApi } from "@/api/client";
import { ApiError, RawResponseError } from "@/api/errors";
import { unwrapResp } from "@/api/unwrap";
import type {
  AdminSystemStatus,
  AndroidReleaseInfo,
  AppLogEntry,
  AuditLogEntry,
  RoomDetail,
} from "@/types/admin";
import type { ApiResponse, PaginatedData } from "@/types/api";

function buildQuery(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export const adminAPI = {
  getStatus: (signal?: AbortSignal) =>
    requestApi<AdminSystemStatus>("/api/admin/status", { signal }),

  getGoroutineTrace: (signal?: AbortSignal) =>
    requestApi<{ trace: string }>("/api/admin/status/goroutines", { signal }),

  getRoomDetail: (code: string, signal?: AbortSignal) =>
    requestApi<RoomDetail>(`/api/admin/rooms/${encodeURIComponent(code)}`, {
      signal,
    }),

  getAppDates: (signal?: AbortSignal) =>
    requestApi<string[]>("/api/admin/logs/app/dates", { signal }),

  getAppLogs: (
    params: {
      date?: string;
      level?: string;
      msg?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal,
  ) =>
    requestApi<PaginatedData<AppLogEntry>>(`/api/admin/logs/app${buildQuery(params)}`, {
      signal,
    }),

  getAppLogDetail: (params: { date: string; ts: string; caller?: string }) =>
    requestApi<Record<string, unknown>>(
      `/api/admin/logs/app/detail${buildQuery(params)}`,
    ),

  deleteAppLogsBefore: (beforeDate: string) =>
    requestApi<void>("/api/admin/logs/app", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ before_date: beforeDate }),
    }),

  getAuditDates: (signal?: AbortSignal) =>
    requestApi<string[]>("/api/admin/logs/audit/dates", { signal }),

  getAuditLogs: (
    params: {
      date?: string;
      username?: string;
      method?: string;
      status?: number;
      path?: string;
      ip_address?: string;
      request_id?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal,
  ) =>
    requestApi<PaginatedData<AuditLogEntry>>(
      `/api/admin/logs/audit${buildQuery(params)}`,
      { signal },
    ),

  getAuditLogDetail: (params: {
    date: string;
    request_id?: string;
    timestamp?: string;
  }) => requestApi<AuditLogEntry>(`/api/admin/logs/audit/detail${buildQuery(params)}`),

  deleteAuditLogsBefore: (beforeDate: string) =>
    requestApi<void>("/api/admin/logs/audit", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ before_date: beforeDate }),
    }),

  getAndroidRelease: (signal?: AbortSignal) =>
    requestApi<AndroidReleaseInfo>("/api/admin/android", { signal }),

  uploadAndroidApk: (
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<AndroidReleaseInfo> =>
    new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append("file", file);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", apiUrl("/api/admin/android/upload"));
      xhr.setRequestHeader("Accept", "application/json");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      };
      xhr.onload = () => {
        try {
          const payload = JSON.parse(xhr.responseText) as ApiResponse<AndroidReleaseInfo>;
          resolve(unwrapResp<AndroidReleaseInfo>(payload));
        } catch (error) {
          if (error instanceof ApiError || error instanceof RawResponseError) {
            reject(error);
          } else {
            reject(new RawResponseError(xhr.responseText || `HTTP ${xhr.status}`));
          }
        }
      };
      xhr.onerror = () => reject(new ApiError(0, "上传失败，请检查网络连接"));
      xhr.onabort = () => reject(new ApiError(0, "上传已取消"));
      xhr.send(formData);
    }),
};
