// What each supported slip carries, in plain words. Where an amount goes on a return depends on the
// person's situation (foreign tax credit, CPP vs second CPP, other income), so the demo stops at the slip.
import templatesJson from "../data/templates.json";

export type Form = "T4" | "T4A" | "T5";
export const RETURN_YEAR = 2026;

export interface BoxDef {
  code: string;
  label: string;
  main?: boolean; // shown on the manual-entry fallback
}

export const FORM_NAMES: Record<Form, string> = {
  T4: "Statement of Remuneration Paid",
  T4A: "Statement of Pension, Retirement, Annuity, and Other Income",
  T5: "Statement of Investment Income",
};

export const PLAIN_NAMES: Record<Form, string> = {
  T4: "Employment income slip",
  T4A: "Pension and other income slip",
  T5: "Investment income slip",
};

export const BOXES: Record<Form, BoxDef[]> = {
  T4: [
    { code: "14", label: "Employment income", main: true },
    { code: "22", label: "Income tax deducted", main: true },
    { code: "16", label: "CPP contributions", main: true },
    { code: "16A", label: "Second CPP contributions" },
    { code: "17", label: "QPP contributions" },
    { code: "17A", label: "Second QPP contributions" },
    { code: "18", label: "EI premiums", main: true },
    { code: "20", label: "RPP contributions" },
    { code: "24", label: "EI insurable earnings" },
    { code: "26", label: "CPP pensionable earnings" },
    { code: "44", label: "Union dues" },
    { code: "46", label: "Charitable donations" },
    { code: "52", label: "Pension adjustment" },
    { code: "55", label: "PPIP premiums" },
    { code: "56", label: "PPIP insurable earnings" },
  ],
  T4A: [
    { code: "016", label: "Pension", main: true },
    { code: "018", label: "Lump-sum payments" },
    { code: "020", label: "Self-employed commissions" },
    { code: "022", label: "Income tax deducted", main: true },
    { code: "024", label: "Annuities" },
    { code: "028", label: "Other income" },
    { code: "048", label: "Fees for services" },
  ],
  T5: [
    { code: "24", label: "Eligible dividends paid" },
    { code: "25", label: "Eligible dividends, taxable", main: true },
    { code: "26", label: "Dividend tax credit (eligible)", main: true },
    { code: "10", label: "Other dividends paid" },
    { code: "11", label: "Other dividends, taxable" },
    { code: "12", label: "Dividend tax credit (other)" },
    { code: "13", label: "Interest", main: true },
    { code: "14", label: "Other income from Canadian sources" },
    { code: "15", label: "Foreign income" },
    { code: "16", label: "Foreign tax paid" },
    { code: "17", label: "Royalties from Canadian sources" },
    { code: "18", label: "Capital gains dividends" },
  ],
};

export function boxDef(form: Form, code: string): BoxDef | undefined {
  return BOXES[form].find((b) => b.code === normCode(form, code));
}

export function normCode(form: Form, code: string): string {
  const c = code.trim().toUpperCase().replace(/^0+(?=\d)/, "");
  if (form === "T4A") return c.padStart(3, "0");
  return c;
}

export interface TemplateWidget {
  full: string;
  leaf: string;
  key: string;
  label: string;
  type: string;
  rect: [number, number, number, number];
}
export interface Template {
  file: string;
  page: [number, number];
  pitch: number;
  slipBox: [number, number, number, number];
  widgets: TemplateWidget[];
  anchors: { word: string; rect: number[] }[];
  words: { t: string; r: [number, number, number, number] }[];
  otherAll: { copy: number; full: string; leaf: string; label: string; rect: [number, number, number, number] }[];
}
export const TEMPLATES = templatesJson as unknown as Record<Form, Template>;

export const CRA_LINKS: Record<Form, string> = {
  T4: "https://www.canada.ca/en/revenue-agency/services/forms-publications/forms/t4.html",
  T4A: "https://www.canada.ca/en/revenue-agency/services/forms-publications/forms/t4a.html",
  T5: "https://www.canada.ca/en/revenue-agency/services/forms-publications/forms/t5.html",
};
