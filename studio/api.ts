const secret = location.hash.slice(1);
export type Block = {
  text: string;
  kind: string;
  level?: number;
  paragraph: number;
  id?: string;
  protected?: boolean;
  table?: boolean;
};
export type DocInfo = {
  objects?: Record<string, number>;
  blocks?: Block[];
  page_count?: number;
  revision?: string;
  paragraph_styles?: string[];
};
export type FileTab = {
  id: string;
  name: string;
  ext: string;
  key: string;
  text?: string;
  info?: DocInfo;
  modified?: boolean;
};
export type Engines = {
  platform: string;
  tools: Record<string, string | null>;
  routes: Record<
    string,
    {
      source: string;
      target: string;
      labels: string[];
      available: boolean;
      missing: string[];
      external: boolean;
    }
  >;
};
export type Plan = {
  revision: string;
  profile_revision: string;
  changes: Array<{ target: string; property: string; before: unknown; after: unknown }>;
};
export async function post(action: string, body: Blob | string) {
  const response = await fetch("/" + action, {
    method: "POST",
    body,
    headers: { Authorization: "Bearer " + secret },
  });
  if (!response.ok) {
    const issue = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(issue.error || response.statusText);
  }
  return response;
}
export async function call<T>(action: string, data: object): Promise<T> {
  return (await post(action, JSON.stringify(data))).json();
}
export async function output(action: string, data: object) {
  return (await post(action, JSON.stringify(data))).blob();
}
export async function upload(ext: string, file: Blob) {
  return (await (await post("upload/" + ext, file)).json()).key as string;
}
export function discard(key: string) {
  if (key) void call("discard", { key }).catch(() => {});
}
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export async function openFile(file: File): Promise<FileTab> {
  const name = file.name,
    ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  if (ext === ".md" || ext === ".tex")
    return {
      id: crypto.randomUUID(),
      name,
      ext,
      key: "",
      text: new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()),
    };
  if (![".docx", ".pdf"].includes(ext)) throw new Error("DOCX · PDF · Markdown · TeX");
  const key = await upload(ext, file);
  try {
    return { id: key, name, ext, key, info: await call<DocInfo>("info", { key }) };
  } catch (e) {
    discard(key);
    throw e;
  }
}

export async function withUploads<T>(fn: (send: typeof upload) => Promise<T>): Promise<T> {
  const keys: string[] = [];
  try {
    return await fn(async (ext, file) => {
      const key = await upload(ext, file);
      keys.push(key);
      return key;
    });
  } finally {
    keys.forEach(discard);
  }
}
