import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { readPdf } from "../src/pipeline/pdfRead";
import { slipsFromFields, classifyFromText } from "../src/pipeline/pdfFields";
import { TEMPLATES, type Form } from "../src/pipeline/forms";
import { parseAmount, runChecks } from "../src/pipeline/checks";
import evalItems from "../src/data/eval.json";

const opts = { standardFontDataUrl: "node_modules/pdfjs-dist/standard_fonts/" };
const load = (p: string) => new Uint8Array(readFileSync(new URL("../public/" + p, import.meta.url)));
const v = (s: { amounts: { code: string; value: number | null }[] }, c: string) => s.amounts.find((a) => a.code === c)?.value;

describe("CRA fillable T5 sample", () => {
  it("pairs other-information amounts by position; the names cross boxes 15 and 16", async () => {
    const r = await readPdf(pdfjs, load("samples/t5-2026.pdf"), opts);
    expect(classifyFromText(r.text).form).toBe("T5");
    const pos = slipsFromFields("T5", r.fields, "position", TEMPLATES.T5.pitch);
    expect(pos).toHaveLength(1);
    expect(pos[0].copies).toBe(3);
    expect([v(pos[0], "14"), v(pos[0], "15"), v(pos[0], "16")]).toEqual([60, 1240, 186]);
    expect(pos[0].flags).toEqual([]);
    expect(pos[0].nameDisagreements.map((d) => d.code).sort()).toEqual(["15", "16"]);
    const name = slipsFromFields("T5", r.fields, "name", TEMPLATES.T5.pitch);
    expect([v(name[0], "15"), v(name[0], "16")]).toEqual([186, 1240]);
    expect(name[0].flags.some((f) => f.code === "16" && f.also?.includes("15"))).toBe(true);
    await r.close();
  });
});

describe("labelled PDFs", () => {
  const pdfs = (evalItems as { id: string; kind: string; path: string; form: string | null; truth: Record<string, number>; expect: string }[]).filter(
    (i) => i.kind === "pdf" && i.form && Object.keys(i.truth).length && i.expect !== "duplicate",
  );
  it("reads every labelled amount exactly when pairing by position", async () => {
    for (const it of pdfs) {
      const r = await readPdf(pdfjs, load(it.path), opts);
      const [s] = slipsFromFields(it.form as Form, r.fields, "position", TEMPLATES[it.form as Form].pitch);
      for (const [code, want] of Object.entries(it.truth)) expect(v(s, code), `${it.id} box ${code}`).toBe(want);
      await r.close();
    }
  });
  it("gets the five side-by-side T5s wrong when pairing by field name", async () => {
    let wrong = 0;
    for (const it of pdfs.filter((p) => p.form === "T5")) {
      const r = await readPdf(pdfjs, load(it.path), opts);
      const [s] = slipsFromFields("T5", r.fields, "name", TEMPLATES.T5.pitch);
      if (Object.entries(it.truth).some(([c, w]) => v(s, c) !== w)) wrong++;
      await r.close();
    }
    expect(wrong).toBe(5);
  });
});

describe("checks", () => {
  it("parses slip amounts and spots typos", () => {
    expect(parseAmount("52,400.00").value).toBe(52400);
    expect(parseAmount("1,2O4.00")).toMatchObject({ value: null, suggestion: 1204 });
  });
  it("applies CRA's T5 dividend formulas", () => {
    const a = (code: string, value: number) => ({ code, label: code, value, raw: String(value), conf: 1 });
    expect(runChecks("T5", 2026, [a("24", 1000), a("25", 1380), a("26", 207.27)])).toEqual([]);
    expect(runChecks("T5", 2026, [a("24", 800), a("25", 1104), a("26", 228.82)])[0].code).toBe("26");
  });
  it("asks about last year's slip and CPP over the 2026 maximum", () => {
    const a = (code: string, value: number) => ({ code, label: code, value, raw: String(value), conf: 1 });
    expect(runChecks("T4", 2025, [a("14", 100)])[0].kind).toBe("year");
    expect(runChecks("T4", 2026, [a("16", 4320.45)])[0].code).toBe("16");
  });
});
