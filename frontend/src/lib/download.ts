/** Browser helpers: clipboard and file download. */

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path below.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function downloadText(filename: string, content: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "download.txt";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function mimeFor(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".json") || lower.endsWith(".har") || lower.endsWith(".map")) return "application/json;charset=utf-8";
  if (lower.endsWith(".md")) return "text/markdown;charset=utf-8";
  if (lower.endsWith(".py")) return "text/x-python;charset=utf-8";
  if (lower.endsWith(".ts")) return "text/typescript;charset=utf-8";
  if (lower.endsWith(".js")) return "text/javascript;charset=utf-8";
  if (lower.endsWith(".sh")) return "application/x-sh;charset=utf-8";
  return "text/plain;charset=utf-8";
}
