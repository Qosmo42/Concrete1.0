// Reads a photo or screenshot of a slip in the browser: a sharpness check, then OCR with
// tesseract.js, then lines the photo up against the CRA form's own layout to read each box.
import { BOXES, TEMPLATES, normCode, boxDef, type Form } from "./forms";
import { parseAmount, runChecks } from "./checks";
import { classifyFromText } from "./pdfFields";
import type { Amount, Rect } from "./types";

export interface OcrWord {
  text: string;
  conf: number; // 0..100
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

/** Variance of the Laplacian on a grey, downscaled copy. Low means blurry. */
export function sharpness(img: ImageData): number {
  const { width: w, height: h, data } = img;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  let sum = 0;
  let sum2 = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      sum += l;
      sum2 += l * l;
      n++;
    }
  }
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

export const SHARPNESS_MIN = 60;

export function grey(canvas: HTMLCanvasElement, width = 800): ImageData {
  const s = Math.min(1, width / canvas.width);
  const c = document.createElement("canvas");
  c.width = Math.round(canvas.width * s);
  c.height = Math.round(canvas.height * s);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let workerPromise: Promise<any> | null = null;
export async function ocr(canvas: HTMLCanvasElement, onProgress?: (p: number) => void): Promise<OcrWord[]> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(({ createWorker }) =>
      createWorker("eng", 1, {
        logger: (m: { status: string; progress: number }) => {
          if (m.status === "recognizing text") progressCb?.(m.progress);
        },
      }),
    );
    workerPromise.catch(() => (workerPromise = null));
  }
  progressCb = onProgress;
  const worker = await workerPromise;
  await worker.setParameters({ user_defined_dpi: "300", debug_file: "/dev/null" });
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  const words: OcrWord[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words as any[]) {
    words.push({ text: w.text, conf: w.confidence, bbox: w.bbox });
  }
  return words;
}
let progressCb: ((p: number) => void) | undefined;

const norm = (t: string) => t.toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z']/g, "");

/** Finds scale and offset that map the form's PDF points onto the photo, from words printed once on the form. */
export function align(form: Form, words: OcrWord[]): { s: number; tx: number; ty: number; matched: number } | null {
  const tpl = TEMPLATES[form];
  const byText = new Map<string, OcrWord[]>();
  for (const w of words) {
    const k = norm(w.text);
    if (k.length >= 4) byText.set(k, [...(byText.get(k) ?? []), w]);
  }
  const pairs: { t: [number, number]; o: [number, number] }[] = [];
  for (const tw of tpl.words) {
    const hits = byText.get(norm(tw.t));
    if (!hits || hits.length !== 1) continue;
    const o = hits[0].bbox;
    pairs.push({ t: [(tw.r[0] + tw.r[2]) / 2, (tw.r[1] + tw.r[3]) / 2], o: [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2] });
  }
  if (pairs.length < 4) return null;
  const scales: number[] = [];
  for (let i = 0; i < pairs.length; i++)
    for (let j = i + 1; j < pairs.length; j++) {
      const dt = Math.hypot(pairs[i].t[0] - pairs[j].t[0], pairs[i].t[1] - pairs[j].t[1]);
      if (dt < 80) continue;
      scales.push(Math.hypot(pairs[i].o[0] - pairs[j].o[0], pairs[i].o[1] - pairs[j].o[1]) / dt);
    }
  if (scales.length < 3) return null;
  const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const s = med(scales);
  const tx = med(pairs.map((p) => p.o[0] - s * p.t[0]));
  const ty = med(pairs.map((p) => p.o[1] - s * p.t[1]));
  const inliers = pairs.filter((p) => Math.hypot(p.o[0] - (s * p.t[0] + tx), p.o[1] - (s * p.t[1] + ty)) < 6 * s);
  if (inliers.length < 4) return null;
  return { s, tx, ty, matched: inliers.length };
}

function wordsIn(words: OcrWord[], r: Rect, t: { s: number; tx: number; ty: number }, padPt = 1.5) {
  const x0 = t.s * (r[0] - padPt) + t.tx;
  const x1 = t.s * (r[2] + padPt) + t.tx;
  const y0 = t.s * (r[1] - padPt) + t.ty;
  const y1 = t.s * (r[3] + padPt) + t.ty;
  return words.filter((w) => {
    const cx = (w.bbox.x0 + w.bbox.x1) / 2;
    const cy = (w.bbox.y0 + w.bbox.y1) / 2;
    return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
  });
}

export function classifyWords(words: OcrWord[]) {
  return classifyFromText(words.map((w) => w.text).join(" "));
}

/** Cuts one box out of the photo, scales it up and erases the printed box lines. If the box has a
 * printed dollars-and-cents divider, returns the two sides separately so the divider can't be read as a digit. */
export function cleanCell(src: HTMLCanvasElement, r: Rect, t: { s: number; tx: number; ty: number }, inset = 1.2): CleanCell {
  const x0 = t.s * (r[0] + inset) + t.tx;
  const y0 = t.s * (r[1] + inset) + t.ty;
  const w = t.s * (r[2] - r[0] - inset * 2);
  const h = t.s * (r[3] - r[1] - inset * 2);
  const k = Math.max(1, 64 / Math.max(h, 1));
  const c = document.createElement("canvas");
  c.width = Math.max(8, Math.round(w * k));
  c.height = Math.max(8, Math.round(h * k));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, x0, y0, w, h, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const W = c.width;
  const H = c.height;
  const dark = new Uint8Array(W * H);
  // Typed values on a filled form are usually coloured ink and the printed form is black.
  // When there is enough coloured ink, keep only that: the box lines vanish without touching a digit.
  let blue = 0;
  for (let i = 0; i < W * H; i++) {
    const [r0, g0, b0] = [img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]];
    if (b0 > r0 + 40 && b0 > g0 + 20 && r0 < 150) blue++;
  }
  const coloured = blue / (W * H) > 0.008;
  for (let i = 0; i < W * H; i++) {
    const [r0, g0, b0] = [img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]];
    if (coloured) dark[i] = b0 > r0 + 30 && b0 > g0 + 15 && r0 < 170 ? 1 : 0;
    else dark[i] = 0.299 * r0 + 0.587 * g0 + 0.114 * b0 < 150 ? 1 : 0;
  }
  if (coloured) {
    let ink = 0;
    for (let i = 0; i < W * H; i++) ink += dark[i];
    return { whole: toCanvas(dark, W, H, 0, W), ink: ink / (W * H) } as CleanCell;
  }
  // printed rules run most of the way across the box; typed digits don't
  const ruleCols: number[] = [];
  for (let x = 0; x < W; x++) {
    let n = 0;
    for (let y = 0; y < H; y++) n += dark[y * W + x];
    if (n > H * 0.7) ruleCols.push(x);
  }
  for (const x of ruleCols) for (let y = 0; y < H; y++) dark[y * W + x] = 0;
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = 0; x < W; x++) n += dark[y * W + x];
    if (n > W * 0.6) for (let x = 0; x < W; x++) dark[y * W + x] = 0;
  }
  // a rule in the right part of the box, away from the edges, is the cents divider
  const inner = ruleCols.filter((x) => x > W * 0.55 && x < W - 6);
  const divider = inner.length ? Math.round(inner.reduce((a, b) => a + b, 0) / inner.length) : null;
  let ink = 0;
  for (let i = 0; i < W * H; i++) ink += dark[i];
  const part = (from: number, to: number) => toCanvas(dark, W, H, from, to);
  const inkIn = (from: number, to: number) => {
    let n = 0;
    for (let y = 0; y < H; y++) for (let x = from; x < to; x++) n += dark[y * W + x];
    return n / Math.max(1, (to - from) * H);
  };
  const res: CleanCell =
    divider === null
      ? { whole: part(0, W), ink: ink / (W * H) }
      : { whole: part(0, W), ink: ink / (W * H), dollars: part(0, divider - 2), cents: part(divider + 3, W), centsInk: inkIn(divider + 3, W) };
  return res;
}

interface CleanCell {
  whole: HTMLCanvasElement;
  ink: number;
  dollars?: HTMLCanvasElement;
  cents?: HTMLCanvasElement;
  centsInk?: number;
}

function toCanvas(dark: Uint8Array, W: number, H: number, from: number, to: number) {
  const out = document.createElement("canvas");
  const pw = Math.max(4, to - from);
  out.width = pw + 40;
  out.height = H + 40;
  const o = out.getContext("2d")!;
  const im = o.createImageData(pw, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < pw; x++) {
      const v = dark[y * W + from + x] ? 0 : 255;
      const j = (y * pw + x) * 4;
      im.data[j] = im.data[j + 1] = im.data[j + 2] = v;
      im.data[j + 3] = 255;
    }
  o.fillStyle = "#fff";
  o.fillRect(0, 0, out.width, out.height);
  o.putImageData(im, 20, 20);
  return out;
}

async function readCell(cell: HTMLCanvasElement, whitelist: string): Promise<{ text: string; conf: number }> {
  const worker = await workerPromise;
  await worker.setParameters({ tessedit_char_whitelist: whitelist, tessedit_pageseg_mode: "7", user_defined_dpi: "300", debug_file: "/dev/null" });
  const { data } = await worker.recognize(cell);
  return { text: (data.text ?? "").trim().replace(/\s+/g, ""), conf: (data.confidence ?? 0) / 100 };
}

/** Slips always print cents, so the last two digits are cents. Separators the camera blurred
 * (a comma read as a point) don't change the value; a lost decimal point lowers confidence so we ask. */
export function normaliseOcrAmount(text: string, conf: number): { text: string; conf: number } {
  const t = text.replace(/\s+/g, "");
  const digits = t.replace(/\D/g, "");
  if (digits.length < 3) return { text: t, conf: Math.min(conf, 0.5) };
  const clearCents = /[.,]\d{2}$/.test(t);
  const dollars = t.replace(/[.,]\d{2}$/, "");
  const groupsOk = !/[.,]/.test(dollars) || /^\d{1,3}([.,]\d{3})+$/.test(dollars);
  const value = `${digits.slice(0, -2)}.${digits.slice(-2)}`;
  return { text: value, conf: clearCents && groupsOk ? conf : Math.min(conf, 0.6) };
}

/** Reads a typed amount from a cleaned box. */
async function readAmount(c: CleanCell): Promise<{ text: string; conf: number }> {
  if (c.dollars && c.cents) {
    const d = await readCell(c.dollars, "0123456789,.");
    const cents = c.centsInk && c.centsInk > 0.01 ? await readCell(c.cents, "0123456789") : { text: "00", conf: 1 };
    const ok = /^\d{2}$/.test(cents.text);
    return normaliseOcrAmount(`${d.text.replace(/[.,]+$/, "")}.${ok ? cents.text : "00"}`, ok ? Math.min(d.conf, cents.conf) : 0.5);
  }
  const r = await readCell(c.whole, "0123456789.,-");
  return normaliseOcrAmount(r.text, r.conf);
}

async function resetWorker() {
  const worker = await workerPromise;
  await worker.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "3", user_defined_dpi: "300", debug_file: "/dev/null" });
}

const INK_MIN = 0.012;

/** Reads copy 1 of a slip from a photo, box by box, using the form's field layout. */
export async function readAligned(form: Form, src: HTMLCanvasElement, words: OcrWord[], t: { s: number; tx: number; ty: number }) {
  const tpl = TEMPLATES[form];
  const amounts: Amount[] = [];
  const known = new Set(BOXES[form].map((b) => b.code));
  try {
    for (const w of tpl.widgets) {
      if (/Other information/i.test(w.label)) continue;
      const m = w.label.match(/\bBox (\d{2,3}[A-Z]?)\b/);
      if (!m || !known.has(normCode(form, m[1]))) continue;
      const cell = cleanCell(src, w.rect, t);
      if (cell.ink < INK_MIN) continue;
      const r = await readAmount(cell);
      if (!/\d/.test(r.text)) continue;
      const p = parseAmount(r.text);
      const def = boxDef(form, m[1])!;
      amounts.push({ code: def.code, label: def.label, value: p.value, raw: r.text, conf: r.conf, rect: w.rect });
    }
    // other information: the code cell and the amount cell printed beside it
    const codeCells = tpl.widgets.filter((w) => /Other information/i.test(w.label) && /Box\. Instance/i.test(w.label));
    const amtCells = tpl.widgets.filter((w) => /Other information/i.test(w.label) && /Amount\. Instance/i.test(w.label));
    for (const c of codeCells) {
      const cc = cleanCell(src, c.rect, t);
      if (cc.ink < INK_MIN) continue;
      const code = await readCell(cc.whole, "0123456789");
      if (!code.text) continue;
      const cy = (c.rect[1] + c.rect[3]) / 2;
      const a = amtCells
        .filter((x) => Math.abs((x.rect[1] + x.rect[3]) / 2 - cy) < 4 && x.rect[0] > c.rect[0])
        .sort((p, q) => p.rect[0] - q.rect[0])[0];
      if (!a) continue;
      const ac = cleanCell(src, a.rect, t);
      if (ac.ink < INK_MIN) continue;
      const r = await readAmount(ac);
      const p = parseAmount(r.text);
      const def = boxDef(form, code.text);
      amounts.push({
        code: normCode(form, code.text),
        label: def?.label ?? `Other information, box ${code.text}`,
        value: p.value,
        raw: r.text,
        conf: Math.min(r.conf, code.conf),
        rect: a.rect,
        codeRect: c.rect,
      });
    }
  } finally {
    await resetWorker();
  }
  const yw = tpl.widgets.find((w) => /Year/.test(w.leaf));
  const yearTxt = yw ? wordsIn(words, yw.rect, t, 3).map((x) => x.text).join("") : "";
  const year = /^(19|20)\d{2}$/.test(yearTxt) ? parseInt(yearTxt, 10) : null;
  const pw = tpl.widgets.find((w) => (form === "T5" ? /PayersName/.test(w.full) : /EmployersName/.test(w.full)));
  let payer = "";
  if (pw) {
    const ws = wordsIn(words, pw.rect, t).sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
    const firstLineY = ws[0]?.bbox.y0;
    payer = ws
      .filter((w) => Math.abs(w.bbox.y0 - firstLineY) < 8 * t.s)
      .sort((a, b) => a.bbox.x0 - b.bbox.x0)
      .map((w) => w.text)
      .join(" ");
  }
  const order = BOXES[form].map((b) => b.code);
  amounts.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  return { year, payer, amounts, flags: runChecks(form, year, amounts) };
}
