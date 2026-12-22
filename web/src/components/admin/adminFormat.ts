export function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days} 天 ${hours} 时 ${mins} 分`;
  if (hours > 0) return `${hours} 时 ${mins} 分`;
  return `${mins} 分 ${total % 60} 秒`;
}

export function formatMB(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export function formatDateTime(raw?: string): string {
  if (!raw) return "—";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${y}-${mo}-${d} ${hh}:${mm}:${ss}`;
}

export function formatLogTime(raw: string): string {
  if (!raw) return "—";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  const ms = String(date.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function formatRelativeDuration(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return "刚刚";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec} 秒`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟`;
  const hr = Math.floor(min / 60);
  return `${hr} 小时 ${min % 60} 分`;
}

export function formatClientType(type: string): string {
  if (type === "android") return "Android";
  if (type === "web") return "浏览器";
  return type || "未知";
}

export function formatAudioMode(mode: string, hasAudio: boolean): string {
  if (!hasAudio || mode === "off") return "关闭";
  if (mode === "system") return "系统声音";
  if (mode === "mic") return "麦克风";
  return mode || "开启";
}

export function levelTone(
  level: string,
): "neutral" | "accent" | "success" | "warning" | "danger" {
  switch (level.toUpperCase()) {
    case "ERROR":
    case "FATAL":
    case "PANIC":
      return "danger";
    case "WARN":
      return "warning";
    case "INFO":
      return "accent";
    default:
      return "neutral";
  }
}

export function statusTone(
  status: number,
): "neutral" | "accent" | "success" | "warning" | "danger" {
  if (status >= 500) return "danger";
  if (status >= 400) return "warning";
  if (status >= 200 && status < 300) return "success";
  return "neutral";
}
