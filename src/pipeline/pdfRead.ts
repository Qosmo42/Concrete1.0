// Opens a PDF with pdf.js and returns its form fields, its text and a way to draw page 1.
import type { RawField, Rect } from "./types";

// pdf.js is passed in so the browser build and the Node tests can use their own entry points.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PdfJs = any;

export interface PdfRead {
  pages: number;
  size: [number, number];
  fields: RawField[];
  text: string;
  hasForm: boolean;
  render: (scale: number) => Promise<HTMLCanvasElement>;
  close: () => Promise<void>;
}

export async function readPdf(pdfjs: PdfJs, data: Uint8Array, opts: Record<string, unknown> = {}): Promise<PdfRead> {
  const task = pdfjs.getDocument({ data, isEvalSupported: false, enableXfa: false, ...opts });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  const H = vp.height;
  const annots = await page.getAnnotations({ intent: "display" });
  const fields: RawField[] = [];
  let hasForm = false;
  for (const a of annots) {
    if (a.subtype !== "Widget" || !a.fieldName) continue;
    hasForm = true;
    const [x1, y1, x2, y2] = a.rect as number[];
    const rect: Rect = [x1, H - y2, x2, H - y1];
    const full: string = a.fieldName;
    const m = full.match(/\.Slip(\d)\[0\]/) ?? full.match(/\bSlip(\d)\b/);
    const value = Array.isArray(a.fieldValue) ? a.fieldValue.join(" ") : String(a.fieldValue ?? "");
    fields.push({
      full,
      leaf: full.split(".").pop()!.replace(/\[\d+\]$/, ""),
      label: a.alternativeText ?? "",
      rect,
      value: a.fieldType === "Btn" ? "" : value,
      copy: m ? parseInt(m[1], 10) : 0,
    });
  }
  const tc = await page.getTextContent();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const text = tc.items.map((i: any) => i.str ?? "").join(" ");
  return {
    pages: doc.numPages,
    size: [vp.width, vp.height],
    fields,
    text,
    hasForm,
    render: async (scale: number) => {
      const v = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(v.width);
      canvas.height = Math.floor(v.height);
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: v }).promise;
      return canvas;
    },
    close: () => task.destroy(),
  };
}
