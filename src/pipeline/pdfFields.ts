// Reads a slip from the typed form fields of a PDF. Pure: takes the fields, returns slips.
import { BOXES, normCode, boxDef, type Form } from "./forms";
import { parseAmount, runChecks } from "./checks";
import type { Amount, PairMode, RawField, SlipDoc, Rect } from "./types";

const fixedCode = (f: RawField): string | null => {
  const m = f.label.match(/\bBox (\d{2,3}[A-Z]?)\b/);
  return m ? m[1] : null;
};

/** The box a field's own name claims, read the way a quick script would: the digits at the end of the leaf name. */
const leafIndex = (leaf: string): string | null => {
  const m = leaf.match(/(?:Box|Amount|Line)(\d+[A-Z]?)$/);
  return m ? m[1] : null;
};

const isOtherCode = (f: RawField) => /Other information/i.test(f.label) && /\bBox\. Instance/i.test(f.label);
const isOtherAmount = (f: RawField) => /Other information/i.test(f.label) && /\bAmount\. Instance/i.test(f.label);

export function classifyFromText(text: string): { form: Form | null; foreign: "W-2" | null } {
  const t = text.toLowerCase().replace(/\s+/g, " ");
  if (/statement of remuneration paid|remuneration paid|tat de la r.mun.ration/.test(t)) return { form: "T4", foreign: null };
  if (/statement of pension, retirement|pension, retirement, annuity/.test(t)) return { form: "T4A", foreign: null };
  if (/statement of investment income|revenus de placement/.test(t)) return { form: "T5", foreign: null };
  if (/wage and tax statement|employer identification number|social security/.test(t)) return { form: null, foreign: "W-2" };
  return { form: null, foreign: null };
}

const centre = (r: Rect) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];

interface CopyRead {
  copy: number;
  year: number | null;
  payer: string;
  amounts: Amount[];
  nameDisagreements: SlipDoc["nameDisagreements"];
  filled: number;
}

function readCopy(form: Form, fields: RawField[], mode: PairMode, offsetY: number): CopyRead {
  const amounts: Amount[] = [];
  const nameDisagreements: SlipDoc["nameDisagreements"] = [];
  const shift = (r: Rect): Rect => [r[0], r[1] - offsetY, r[2], r[3] - offsetY];
  let filled = 0;

  // fixed boxes: the tooltip names the box
  for (const f of fields) {
    if (f.value.trim()) filled++;
    if (isOtherCode(f) || isOtherAmount(f)) continue;
    const raw = mode === "position" ? fixedCode(f) : (leafIndex(f.leaf) ?? fixedCode(f));
    if (!raw) continue;
    const def = boxDef(form, raw);
    if (!def || !f.value.trim()) continue;
    const p = parseAmount(f.value);
    amounts.push({ code: def.code, label: def.label, value: p.value, raw: f.value, conf: 1, rect: shift(f.rect) });
  }

  // "other information": a box code field and an amount field side by side
  const codes = fields.filter(isOtherCode).filter((f) => f.value.trim());
  const amts = fields.filter(isOtherAmount);
  for (const c of codes) {
    const [cx, cy] = centre(c.rect);
    // by position: the nearest amount field to the right on the same row
    const byPos = amts
      .filter((a) => Math.abs(centre(a.rect)[1] - cy) < 4 && a.rect[0] > c.rect[0])
      .sort((a, b) => a.rect[0] - cx - (b.rect[0] - cx))[0];
    // by name: the amount field whose leaf name carries the same number as the code field's leaf name
    const idx = leafIndex(c.leaf);
    const byName = amts.find((a) => leafIndex(a.leaf) === idx);
    const chosen = mode === "position" ? byPos : byName;
    const code = normCode(form, c.value);
    const def = boxDef(form, code);
    const label = def?.label ?? `Other information, box ${code}`;
    const posVal = byPos ? parseAmount(byPos.value).value : null;
    const nameVal = byName ? parseAmount(byName.value).value : null;
    if (byPos !== byName) nameDisagreements.push({ code, positionValue: posVal, nameValue: nameVal });
    if (!chosen || !chosen.value.trim()) continue;
    const p = parseAmount(chosen.value);
    amounts.push({
      code,
      label,
      value: p.value,
      raw: chosen.value,
      conf: 1,
      rect: shift(chosen.rect),
      codeRect: shift(c.rect),
      nameCode: byName && byPos && byName !== byPos ? code : undefined,
    });
  }

  const yearField = fields.find((f) => /Year/.test(f.leaf));
  const year = yearField && /^\d{4}$/.test(yearField.value.trim()) ? parseInt(yearField.value.trim(), 10) : null;
  const payerField = fields.find((f) => (form === "T5" ? /PayersName/.test(f.full) : /EmployersName/.test(f.full)));
  const payer = (payerField?.value ?? "").split(/\r?\n/)[0].trim();

  const order = BOXES[form].map((b) => b.code);
  amounts.sort((a, b) => {
    const ia = order.indexOf(a.code);
    const ib = order.indexOf(b.code);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return { copy: 0, year, payer, amounts, nameDisagreements, filled };
}

export function fingerprint(form: Form, year: number | null, payer: string, amounts: Amount[]): string {
  const p = payer.toLowerCase().replace(/[^a-z0-9]/g, "");
  const a = amounts
    .filter((x) => x.value !== null)
    .map((x) => `${x.code}=${x.value!.toFixed(2)}`)
    .sort()
    .join(",");
  return `${form}|${year}|${p}|${a}`;
}

/** Turns the fields of one page into slips. Identical copies count once. */
export function slipsFromFields(form: Form, fields: RawField[], mode: PairMode, pitch: number) {
  const byCopy = new Map<number, RawField[]>();
  for (const f of fields) {
    if (!f.copy) continue;
    byCopy.set(f.copy, [...(byCopy.get(f.copy) ?? []), f]);
  }
  const reads: (CopyRead & { fp: string })[] = [];
  for (const [copy, fs] of [...byCopy.entries()].sort((a, b) => a[0] - b[0])) {
    const r = readCopy(form, fs, mode, (copy - 1) * pitch);
    r.copy = copy;
    if (r.filled === 0) continue;
    reads.push({ ...r, fp: fingerprint(form, r.year, r.payer, r.amounts) });
  }
  const groups: { read: (typeof reads)[number]; copies: number }[] = [];
  for (const r of reads) {
    const g = groups.find((x) => x.read.fp === r.fp);
    if (g) g.copies++;
    else groups.push({ read: r, copies: 1 });
  }
  return groups.map(({ read, copies }) => ({
    copy: read.copy,
    copies,
    year: read.year,
    payer: read.payer,
    amounts: read.amounts,
    nameDisagreements: read.nameDisagreements,
    flags: runChecks(form, read.year, read.amounts),
  }));
}
