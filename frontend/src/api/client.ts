import { useState, useEffect } from "react";
import type { Upload } from "../types";
export const base = (import.meta.env.VITE_API_BASE_URL || "").replace(
  /\/$/,
  "",
);
export const logout = () => {
  sessionStorage.removeItem("dg");
  location.replace("/");
};
export const date = (s: string) =>
  s ? new Date(s).toLocaleDateString("en-GB").replaceAll("/", "-") : "—";
export const number = (n: any) =>
  n == null || n === ""
    ? "—"
    : Number(n).toLocaleString("en-US", { maximumFractionDigits: 4 });
export async function api<T = any>(
  path: string,
  method = "GET",
  body?: any,
): Promise<T> {
  const token = sessionStorage.getItem("dg");
  const res = await fetch(base + "/api/v1/" + path, {
    method,
    headers: {
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) logout();
    throw Error(data.detail || "Request failed");
  }
  return data;
}
export function useData<T = any>(path: string) {
  const [data, set] = useState<T>(),
    [error, err] = useState(""),
    [tick, bump] = useState(0);
  useEffect(() => {
    let live = true;
    err("");
    set(undefined);
    if (path)
      api<T>(path)
        .then((x) => {
          if (live) set(x);
        })
        .catch((e) => {
          if (live) err(e.message);
        });
    return () => {
      live = false;
    };
  }, [path, tick]);
  return { data, error, refresh: () => bump((x) => x + 1) };
}
export async function upload(
  d: string,
  file: File,
  format_options: object,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const path = "datasets/" + d + "/uploads/";
  let job = await api<Upload>(path + "initiate", "POST", {
    filename: file.name,
    size_bytes: file.size,
    format_options,
  });
  const root = path + job.upload_id + "/";
  let offset = 0;
  const etags: string[] = [];
  try {
    for (let i = 0; i < job.parts.length; i++) {
      const size = job.parts[i].size;
      for (let retry = 0; ; retry++) {
        if (signal.aborted) throw Error("Cancelled");
        try {
          const tag = await new Promise<string>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("PUT", job.parts[i].url);
            if (!job.multipart && base)
              xhr.setRequestHeader("If-None-Match", "*");
            const stop = () => xhr.abort();
            signal.addEventListener("abort", stop, { once: true });
            xhr.onloadend = () => signal.removeEventListener("abort", stop);
            xhr.upload.onprogress = (e) =>
              progress(Math.floor(((offset + e.loaded) * 100) / file.size));
            xhr.onload = () => {
              const etag = xhr.getResponseHeader("ETag");
              if (xhr.status >= 200 && xhr.status < 300 && etag) resolve(etag);
              else reject(Error("Object upload failed"));
            };
            xhr.onabort = () => reject(Error("Cancelled"));
            xhr.onerror = xhr.ontimeout = () =>
              reject(Error("Connection failed"));
            xhr.timeout = 240000;
            xhr.send(file.slice(offset, offset + size));
          });
          etags.push(tag);
          break;
        } catch (e) {
          if (signal.aborted || retry >= 2) throw e;
          job = await api<Upload>(root + "refresh", "POST", {});
        }
      }
      offset += size;
    }
    if (signal.aborted) throw Error("Cancelled");
    return await api(root + "complete", "POST", { etags });
  } catch (e) {
    await api(root + "abort", "POST", {}).catch(() => {});
    throw e;
  }
}
