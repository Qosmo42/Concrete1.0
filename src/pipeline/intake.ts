// One entry point for every document: a PDF, a photo, or an imported record.
// It classifies, reads, checks, de-duplicates and says what to do when any step fails.
import { TEMPLATES, PLAIN_NAMES, type Form } from "./forms";
import { readPdf } from "./pdfRead";
import { slipsFromFields, classifyFromText, fingerprint } from "./pdfFields";
import { runChecks } from "./checks";
import { sharpness, grey, SHARPNESS_MIN, ocr, align, classifyWords, readAligned } from "./imageRead";
import { track } from "./telemetry";
import type { Outcome, PairMode, SlipDoc, SlipView } from "./types";

export interface Input {
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** "1 amount", "3 amounts" */
export const n = (k: number, word: string) => `${k} ${word}${k === 1 ? "" : "s"}`;

export type Step = { id: string; text: string; state: "run" | "done" | "warn" | "fail"; progress?: number };
export type StepFn = (s: Step) => void;

const MAX_BYTES = 15 * 1024 * 1024;
let seq = 0;
const newId = () => `doc-${++seq}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pdfjsP: Promise<any> | null = null;
async function pdfjs() {
  if (!pdfjsP) {
    pdfjsP = Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]).then(([lib, w]) => {
      lib.GlobalWorkerOptions.workerSrc = w.default;
      return lib;
    });
  }
  return pdfjsP;
}

export async function loadSample(path: string, name: string): Promise<Input> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`could not load ${path}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  return { name, type: res.headers.get("content-type") ?? (path.endsWith(".pdf") ? "application/pdf" : "image/jpeg"), bytes };
}

const isPdf = (i: Input) => i.type.includes("pdf") || /\.pdf$/i.test(i.name) || (i.bytes[0] === 0x25 && i.bytes[1] === 0x50);
const isImage = (i: Input) => /image\/(png|jpe?g|webp|gif|bmp)/.test(i.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(i.name);

async function toCanvas(i: Input, maxW = 2600): Promise<HTMLCanvasElement> {
  const blob = new Blob([i.bytes as BlobPart], { type: i.type || "image/jpeg" });
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, maxW / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

const normPayer = (p: string) => p.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Same slip from another source: same form, year and payer, and most amounts agree to the cent. */
export function sameSlip(a: SlipDoc, b: SlipDoc): boolean {
  if (fingerprint(a.form, a.year, a.payer, a.amounts) === fingerprint(b.form, b.year, b.payer, b.amounts)) return true;
  if (a.form !== b.form || a.year !== b.year || !a.payer || normPayer(a.payer) !== normPayer(b.payer)) return false;
  const codes = new Set([...a.amounts, ...b.amounts].map((x) => x.code));
  let match = 0;
  for (const c of codes) {
    const va = a.amounts.find((x) => x.code === c)?.value;
    const vb = b.amounts.find((x) => x.code === c)?.value;
    if (va != null && vb != null && Math.abs(va - vb) < 0.005) match++;
  }
  return match * 2 >= codes.size;
}

export const SOURCE_RANK: Record<SlipDoc["source"], number> = { photo: 1, typed: 2, import: 3, pdf: 3 };

function dedupe(doc: SlipDoc, existing: SlipDoc[]): Outcome {
  const same = existing.find((d) => sameSlip(d, doc));
  if (same) {
    track("doc.duplicate_skipped", `Skipped a second copy of the ${doc.form} from ${doc.payer || "the same payer"}`, "ask", {
      form: doc.form,
      source: doc.source,
      firstSource: same.source,
    });
    return { kind: "duplicate", doc, of: same };
  }
  if (doc.flags.length) {
    for (const f of doc.flags)
      track("doc.field_flagged", f.message, "ask", { form: doc.form, box: f.code ?? null, rule: f.kind });
    return { kind: "ask", doc };
  }
  track("doc.added", `Added the ${doc.form} from ${doc.payer || "an unnamed payer"}`, "good", { form: doc.form, source: doc.source, amounts: doc.amounts.length });
  return { kind: "added", doc };
}

function reject(o: Extract<Outcome, { kind: "rejected" }>, step: StepFn): Outcome {
  step({ id: "result", text: o.message, state: "fail" });
  track(`doc.rejected.${o.reason}`, o.message, "bad", { reason: o.reason, guess: o.guessForm ?? null });
  return o;
}

export async function intake(input: Input, mode: PairMode, existing: SlipDoc[], step: StepFn): Promise<Outcome[]> {
  track("doc.received", `Received ${input.name}`, "info", { bytes: input.bytes.length, type: input.type || "unknown" });
  step({ id: "recv", text: "Got it", state: "done" });
  if (input.bytes.length > MAX_BYTES) {
    return [reject({ kind: "rejected", reason: "too-big", message: "That file is over 15 MB. A photo of just the slip works best." }, step)];
  }
  if (isPdf(input)) return readPdfInput(input, mode, existing, step);
  if (isImage(input)) return readImageInput(input, existing, step);
  return [reject({ kind: "rejected", reason: "file-type", message: "I can read PDFs and photos (JPG, PNG, WebP). Try saving it as one of those." }, step)];
}

async function readPdfInput(input: Input, mode: PairMode, existing: SlipDoc[], step: StepFn): Promise<Outcome[]> {
  step({ id: "read", text: "Opening the PDF", state: "run" });
  const lib = await pdfjs();
  let r;
  try {
    r = await readPdf(lib, input.bytes.slice(), { standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`, useSystemFonts: false });
  } catch {
    return [reject({ kind: "rejected", reason: "unreadable", message: "That PDF wouldn't open. It may be damaged or password-protected." }, step)];
  }
  step({ id: "read", text: "Opened the PDF", state: "done" });
  const cls = classifyFromText(r.text);
  if (cls.foreign) {
    await r.close();
    return [
      reject(
        { kind: "rejected", reason: "wrong-form", message: "This demo only supports Canadian T4, T4A and T5 slips." },
        step,
      ),
    ];
  }
  if (!cls.form) {
    if (r.text.trim().length < 20) {
      step({ id: "read", text: "No text in this PDF, reading it as a scan", state: "warn" });
      const canvas = await r.render(2.6);
      await r.close();
      const bytes = await new Promise<Uint8Array>((res) =>
        canvas.toBlob(async (b) => res(new Uint8Array(await b!.arrayBuffer())), "image/png"),
      );
      return readImageInput({ name: input.name, type: "image/png", bytes }, existing, step);
    }
    await r.close();
    return [reject({ kind: "rejected", reason: "not-a-slip", message: "I couldn't find a T4, T4A or T5 in this PDF." }, step)];
  }
  const form = cls.form;
  track("doc.classified", `Looks like a ${form}`, "info", { form, by: "printed title", source: "pdf" });
  step({ id: "classify", text: `This is a ${form}, ${PLAIN_NAMES[form].toLowerCase()}`, state: "done" });

  if (!r.hasForm || r.fields.every((f) => !f.value.trim())) {
    if (r.hasForm) {
      await r.close();
      return [reject({ kind: "rejected", reason: "blank", message: `This ${form} is blank. Fill in the boxes first, or add the one your payer sent you.`, guessForm: form }, step)];
    }
    step({ id: "read", text: "No typed boxes, reading it as a scan", state: "warn" });
    const canvas = await r.render(2.6);
    await r.close();
    const bytes = await new Promise<Uint8Array>((res) => canvas.toBlob(async (b) => res(new Uint8Array(await b!.arrayBuffer())), "image/png"));
    return readImageInput({ name: input.name, type: "image/png", bytes }, existing, step);
  }

  const tpl = TEMPLATES[form];
  const slips = slipsFromFields(form, r.fields, mode, tpl.pitch);
  const otherMode: PairMode = mode === "position" ? "name" : "position";
  const alt = slipsFromFields(form, r.fields, otherMode, tpl.pitch);
  const scale = 2;
  const page = await r.render(scale);
  await r.close();
  const outcomes: Outcome[] = [];
  for (const [si, s] of slips.entries()) {
    const off = (s.copy - 1) * tpl.pitch;
    const box = tpl.slipBox;
    const crop = document.createElement("canvas");
    crop.width = Math.round((box[2] - box[0]) * scale);
    crop.height = Math.round((box[3] - box[1]) * scale);
    crop.getContext("2d")!.drawImage(page, box[0] * scale, (box[1] + off) * scale, crop.width, crop.height, 0, 0, crop.width, crop.height);
    const view: SlipView = { url: crop.toDataURL("image/png"), box, width: box[2] - box[0], height: box[3] - box[1], pdfSpace: true };
    const doc: SlipDoc = {
      id: newId(),
      form,
      year: s.year,
      payer: s.payer,
      amounts: s.amounts,
      copies: s.copies,
      source: "pdf",
      fileName: input.name,
      flags: s.flags,
      nameDisagreements: s.nameDisagreements,
      view,
      alt: alt[si]?.amounts,
    };
    track("doc.fields_read", `Read ${n(s.amounts.length, "amount")} from typed boxes`, "info", { form, amounts: s.amounts.length, copiesOnPage: s.copies, pairing: mode });
    if (s.copies > 1) track("doc.copies_merged", `${s.copies} copies on one page, counted once`, "info", { form, copies: s.copies });
    if (s.nameDisagreements.length)
      track("doc.names_disagree", `Field names point at the wrong box for ${n(s.nameDisagreements.length, "amount")}`, mode === "position" ? "info" : "bad", {
        form,
        boxes: s.nameDisagreements.map((d) => d.code).join(","),
        pairing: mode,
      });
    step({ id: "extract", text: `Read ${n(s.amounts.length, "amount")}${s.copies > 1 ? ` (${s.copies} copies on the page, counted once)` : ""}`, state: "done" });
    const o = dedupe(doc, [...existing, ...outcomes.filter((x) => x.kind === "added" || x.kind === "ask").map((x) => (x as { doc: SlipDoc }).doc)]);
    step({
      id: "result",
      text: o.kind === "duplicate" ? "Already added" : o.kind === "ask" ? `${doc.flags.length} to check with you` : "All boxes check out",
      state: o.kind === "added" ? "done" : "warn",
    });
    outcomes.push(o);
  }
  return outcomes;
}

async function readImageInput(input: Input, existing: SlipDoc[], step: StepFn): Promise<Outcome[]> {
  step({ id: "read", text: "Checking the photo", state: "run" });
  let canvas: HTMLCanvasElement;
  try {
    canvas = await toCanvas(input);
  } catch {
    return [reject({ kind: "rejected", reason: "file-type", message: "That image wouldn't open here. Try a JPG or PNG." }, step)];
  }
  const url = canvas.toDataURL("image/jpeg", 0.85);
  const photoView: SlipView = { url, box: [0, 0, canvas.width, canvas.height], width: canvas.width, height: canvas.height, pdfSpace: false };
  const sharp = sharpness(grey(canvas));
  track("photo.quality", `Sharpness ${Math.round(sharp)} (need ${SHARPNESS_MIN})`, sharp < SHARPNESS_MIN ? "bad" : "info", { sharpness: Math.round(sharp), min: SHARPNESS_MIN, width: canvas.width });
  if (sharp < SHARPNESS_MIN) {
    return [
      reject(
        { kind: "rejected", reason: "blurry", message: "This photo is too blurry to read the amounts safely.", detail: "Retake it flat, in good light, or type the main boxes.", view: photoView },
        step,
      ),
    ];
  }
  step({ id: "read", text: "Photo is sharp enough", state: "done" });
  step({ id: "ocr", text: "Reading the text", state: "run", progress: 0 });
  let words;
  let ocrDone = false; // the reader can report progress after it resolves; ignore that
  try {
    words = await ocr(canvas, (p) => !ocrDone && step({ id: "ocr", text: "Reading the text", state: "run", progress: p }));
    ocrDone = true;
  } catch {
    return [reject({ kind: "rejected", reason: "unreadable", message: "The text reader didn't load. You can type the main boxes instead.", view: photoView }, step)];
  }
  step({ id: "ocr", text: "Read the text", state: "done" });
  const cls = classifyWords(words);
  if (cls.foreign) {
    return [reject({ kind: "rejected", reason: "wrong-form", message: "This demo only supports Canadian T4, T4A and T5 slips.", view: photoView }, step)];
  }
  if (!cls.form) {
    return [reject({ kind: "rejected", reason: "not-a-slip", message: "This doesn't look like a T4, T4A or T5.", detail: "If it is one, retake it with the title in the frame.", view: photoView }, step)];
  }
  const form: Form = cls.form;
  track("doc.classified", `Looks like a ${form}`, "info", { form, by: "printed title", source: "photo" });
  step({ id: "classify", text: `This is a ${form}, ${PLAIN_NAMES[form].toLowerCase()}`, state: "done" });
  const t = align(form, words);
  if (!t) {
    return [
      reject(
        { kind: "rejected", reason: "unreadable", message: `I can see it's a ${form}, but couldn't line up its boxes.`, detail: "A flat, straight-on photo works best. Or type the main boxes.", guessForm: form, view: photoView },
        step,
      ),
    ];
  }
  const read = await readAligned(form, canvas, words, t);
  track("doc.fields_read", `Read ${n(read.amounts.length, "amount")} from the photo`, "info", { form, amounts: read.amounts.length, matchedWords: t.matched });
  if (!read.amounts.length) {
    return [reject({ kind: "rejected", reason: "unreadable", message: `I found the ${form} but no amounts in its boxes.`, guessForm: form, view: photoView }, step)];
  }
  step({ id: "extract", text: `Read ${n(read.amounts.length, "amount")}`, state: "done" });
  const doc: SlipDoc = {
    id: newId(),
    form,
    year: read.year,
    payer: read.payer,
    amounts: read.amounts,
    copies: 1,
    source: "photo",
    fileName: input.name,
    flags: read.flags,
    nameDisagreements: [],
    view: { ...photoView, transform: t },
  };
  const o = dedupe(doc, existing);
  step({
    id: "result",
    text: o.kind === "duplicate" ? "Already added" : o.kind === "ask" ? `${doc.flags.length} to check with you` : "All boxes check out",
    state: o.kind === "added" ? "done" : "warn",
  });
  return [o];
}

/** A slip typed in by the person, or returned by an import. Same checks, same de-duplication. */
export function fromValues(form: Form, year: number, payer: string, values: Record<string, number>, source: SlipDoc["source"], existing: SlipDoc[], labelFor: (c: string) => string): Outcome {
  const amounts = Object.entries(values)
    .filter(([, v]) => Number.isFinite(v))
    .map(([code, value]) => ({ code, label: labelFor(code), value, raw: value.toFixed(2), conf: 1 }));
  const doc: SlipDoc = { id: newId(), form, year, payer, amounts, copies: 1, source, fileName: source, flags: runChecks(form, year, amounts), nameDisagreements: [] };
  return dedupe(doc, existing);
}
