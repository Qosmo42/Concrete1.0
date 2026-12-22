/** Veilige upload: type op basis van bestandsinhoud, SVG's worden gecontroleerd en altijd gerasterd.
 *  In productie moet de server dezelfde controles herhalen voordat een bestand wordt opgeslagen. */
export type UpErr = "upType" | "upSize" | "upSvg" | "upFail";
export const MAX = 8 * 1024 * 1024;
const BAD = /<\s*(script|foreignObject|iframe|object|embed|use[^>]+href\s*=\s*["']\s*(?!#))|\son\w+\s*=|javascript:|<!ENTITY|@import|(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|data:text)|url\(\s*["']?\s*(?:https?:|\/\/)/i;
export async function readLogo(f: File): Promise<{ name: string; w: number; h: number; vector: boolean; src: string } | UpErr> {
  if (f.size > MAX) return "upSize";
  const b = new Uint8Array(await f.arrayBuffer());
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47, jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  let blob: Blob, vector = false;
  if (png || jpg) blob = new Blob([b], { type: png ? "image/png" : "image/jpeg" });
  else {
    const s = new TextDecoder().decode(b);
    const doc = /<svg[\s>]/i.test(s) ? new DOMParser().parseFromString(s, "image/svg+xml") : null;
    if (!doc || doc.documentElement.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) return "upType";
    if (BAD.test(s)) return "upSvg";
    const el = doc.documentElement, vb = (el.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
    const w = vb[2] || parseFloat(el.getAttribute("width") ?? "") || 300, h = vb[3] || parseFloat(el.getAttribute("height") ?? "") || 300, k = 1000 / Math.max(w, h);
    el.setAttribute("width", String(w * k)); el.setAttribute("height", String(h * k)); if (!vb[2]) el.setAttribute("viewBox", `0 0 ${w} ${h}`);
    blob = new Blob([new XMLSerializer().serializeToString(el)], { type: "image/svg+xml" }); vector = true;
  }
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, 800 / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
    return { name: f.name.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 60) || "logo", w, h, vector, src: c.toDataURL(jpg ? "image/jpeg" : "image/png", 0.88) };
  } catch { return "upFail"; } finally { URL.revokeObjectURL(url); }
}
