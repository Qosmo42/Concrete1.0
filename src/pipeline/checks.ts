// Rule checks that decide when to ask the person instead of trusting a value.
// Every rule is a published CRA rule or a 2026 limit from canada.ca:
//  - T5 guide (T4015): box 25 = 138% of box 24, box 26 = 15.0198% of box 25,
//    box 11 = 115% of box 10, box 12 = 9.0301% of box 11.
//  - 2026 CPP maximum employee contribution $4,230.45; EI maximum premium $1,123.07 (rate 1.63%).
import { RETURN_YEAR, type Form } from "./forms";
import type { Amount, Flag } from "./types";

export const LIMITS_2026 = { cppMax: 4230.45, eiMax: 1123.07, eiRate: 0.0163 };

const fmt = (v: number) => "$" + v.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = fmt;

/** Parses an amount the way it is printed on a slip. Returns null value with a suggestion when it looks like a typo. */
export function parseAmount(raw: string): { value: number | null; suggestion?: number; clean: boolean } {
  const s = raw.replace(/[|\s$]/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
  if (s === "") return { value: null, clean: true };
  if (/^-?\d+(\.\d{1,2})?$/.test(s)) return { value: round2(parseFloat(s)), clean: true };
  // common slips of the hand or the camera: O for 0, l or I for 1, comma for the decimal point
  const fixed = s
    .replace(/[Oo]/g, "0")
    .replace(/[lI]/g, "1")
    .replace(/,(\d{2})$/, ".$1")
    .replace(/,(?=\d{3}(\D|$))/g, "");
  if (/^-?\d+(\.\d{1,2})?$/.test(fixed)) return { value: null, suggestion: round2(parseFloat(fixed)), clean: false };
  return { value: null, clean: false };
}

export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

const near = (a: number, b: number, tol = 0.011) => Math.abs(a - b) <= tol;

export function runChecks(form: Form, year: number | null, amounts: Amount[]): Flag[] {
  const flags: Flag[] = [];
  const v = (code: string) => amounts.find((a) => a.code === code)?.value ?? null;

  if (year !== null && year !== RETURN_YEAR) {
    flags.push({ kind: "year", message: `This slip is for ${year}. Your return is for ${RETURN_YEAR}.` });
  }

  for (const a of amounts) {
    if (a.value === null && a.raw.trim() !== "") {
      flags.push({
        kind: "format",
        code: a.code,
        message: `Box ${a.code} reads “${a.raw.trim()}”, which isn't a clean amount.`,
        suggestion: parseAmount(a.raw).suggestion,
      });
    }
  }

  if (form === "T5") {
    const pairs: [string, string, number, string][] = [
      ["25", "24", 1.38, "138% of box 24"],
      ["26", "25", 0.150198, "15.0198% of box 25"],
      ["11", "10", 1.15, "115% of box 10"],
      ["12", "11", 0.090301, "9.0301% of box 11"],
    ];
    for (const [code, base, rate, rule] of pairs) {
      const got = v(code);
      const b = v(base);
      if (got === null || b === null) continue;
      const want = round2(b * rate);
      if (!near(got, want)) {
        flags.push({ kind: "check", code, message: `Box ${code} should be ${rule}: ${fmt(want)}. The slip says ${fmt(got)}.`, suggestion: want });
      }
    }
    const fi = v("15");
    const ft = v("16");
    if (ft !== null && ft > 0 && (fi === null || ft > fi)) {
      flags.push({
        kind: "check",
        code: "16",
        also: ["15"],
        message: fi === null ? `Foreign tax paid of ${fmt(ft)} with no foreign income on the slip.` : `Foreign tax paid (${fmt(ft)}) is more than the foreign income (${fmt(fi)}).`,
      });
    }
  }

  if (form === "T4") {
    const cpp = v("16");
    if (cpp !== null && cpp > LIMITS_2026.cppMax + 0.005 && year === 2026) {
      flags.push({ kind: "check", code: "16", message: `CPP of ${fmt(cpp)} is above the 2026 maximum of ${fmt(LIMITS_2026.cppMax)}.` });
    }
    const ei = v("18");
    if (ei !== null && ei > LIMITS_2026.eiMax + 0.005 && year === 2026) {
      flags.push({ kind: "check", code: "18", message: `EI of ${fmt(ei)} is above the 2026 maximum of ${fmt(LIMITS_2026.eiMax)}.` });
    }
    const ins = v("24");
    if (ei !== null && ins !== null && year === 2026 && ei > round2(ins * LIMITS_2026.eiRate) + 1) {
      flags.push({ kind: "check", code: "18", message: `EI of ${fmt(ei)} is more than 1.63% of the insurable earnings in box 24.` });
    }
    const inc = v("14");
    const tax = v("22");
    if (inc !== null && tax !== null && tax > inc) {
      flags.push({ kind: "check", code: "22", message: `Tax deducted (${fmt(tax)}) is more than the income (${fmt(inc)}).` });
    }
  }

  if (form === "T4A") {
    const tax = v("022");
    const income = amounts.filter((a) => a.code !== "022" && a.value !== null).reduce((s, a) => s + (a.value ?? 0), 0);
    if (tax !== null && tax > income) {
      flags.push({ kind: "check", code: "022", message: `Tax deducted (${fmt(tax)}) is more than the income on the slip.` });
    }
  }

  for (const a of amounts) {
    if (a.value !== null && a.conf < 0.8) {
      flags.push({ kind: "ocr", code: a.code, message: `Box ${a.code} was hard to read. Is it ${fmt(a.value)}?` });
    }
  }
  return flags;
}
