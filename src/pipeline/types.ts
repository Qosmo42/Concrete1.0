import type { Form } from "./forms";

export type PairMode = "position" | "name";
export type Rect = [number, number, number, number]; // x0, y0, x1, y1, top-left origin, PDF points

/** One form field as it sits in the file. */
export interface RawField {
  full: string;
  leaf: string;
  label: string; // the field's tooltip text
  rect: Rect;
  value: string;
  copy: number; // 1-based copy on the page (CRA pages hold 2 or 3 copies of a slip)
}

export type FlagKind = "check" | "format" | "ocr" | "year" | "names";

export interface Flag {
  kind: FlagKind;
  code?: string;
  also?: string[]; // other boxes the same question covers
  message: string;
  suggestion?: number;
}

export interface Amount {
  code: string;
  label: string;
  value: number | null;
  raw: string;
  conf: number; // 0..1
  rect?: Rect; // where the amount sits on copy 1
  codeRect?: Rect; // for "other information" amounts, where the box code sits
  nameCode?: string; // the box the field name would give it (other information only)
  confirmed?: boolean;
}

export type Source = "pdf" | "photo" | "import" | "typed";

export interface SlipDoc {
  id: string;
  form: Form;
  year: number | null;
  payer: string;
  amounts: Amount[];
  copies: number;
  source: Source;
  fileName: string;
  flags: Flag[];
  /** what the reader would have produced pairing by field name, when that differs */
  nameDisagreements: { code: string; positionValue: number | null; nameValue: number | null }[];
  view?: SlipView;
  /** the same slip read with the other pairing, for comparison */
  alt?: Amount[];
}

export interface SlipView {
  url: string; // image of the slip (data URL or file URL)
  box: Rect; // the part of the image space to show, in PDF points when pdfSpace, else pixels
  width: number;
  height: number;
  pdfSpace: boolean;
  /** maps PDF points of copy 1 into the image, for photos */
  transform?: { s: number; tx: number; ty: number };
}

export type RejectReason = "blurry" | "wrong-form" | "not-a-slip" | "blank" | "unreadable" | "file-type" | "too-big";

export type Outcome =
  | { kind: "added"; doc: SlipDoc }
  | { kind: "ask"; doc: SlipDoc }
  | { kind: "duplicate"; doc: SlipDoc; of: SlipDoc }
  | { kind: "rejected"; reason: RejectReason; message: string; guessForm?: Form; detail?: string; view?: SlipView };
