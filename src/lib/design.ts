/** Ontwerpmodel van Customize: één bron voor 3D, prijs, winkelwagen en productiebon. */
export const FINISHES = ["matte", "gloss", "metallic"] as const;
export type Finish = (typeof FINISHES)[number];
export const FONTS = ["Anton", "Alfa Slab One", "Inter Variable", "Pinyon Script"] as const;
export const OUNCES = [8, 10, 12, 14, 16, 18] as const;
export const SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
export type Size = (typeof SIZES)[number];
export type Part = string;
export type Zone = string;
type T2 = { nl: string; en: string };
const tt = (nl: string, en: string): T2 => ({ nl, en });

export const CUSTOM_IDS = ["gloves", "shorts", "tracksuit", "shirt", "varsity"] as const;
export type CustomId = (typeof CUSTOM_IDS)[number];
export type CustomDef = {
  id: CustomId; slug: T2; name: T2; one: T2; model: string; base: number;
  parts: Record<string, T2>; /** onderdelen met een kiesbare afwerking */ fin: string[]; finName?: Partial<Record<Finish, T2>>;
  /** breedte in cm, benaderd op het demomodel; aspect = hoogte / breedte */ zones: Record<string, { name: T2; cm: number; view: "front" | "back" | "thumb"; aspect?: number }>;
  materials: Record<string, T2>; sizing: "oz" | "one" | "two"; textZone: string; flagZone: string; logoZone: string;
  /** hoe ver de camera staat en waar hij naar kijkt */ cam: [dist: number, y: number];
};
/** Een nieuw product toevoegen = een GLB met deze meshnamen plus een regel in deze tabel. Prijzen zijn voorbeelden. */
export const CUSTOM: Record<CustomId, CustomDef> = {
  gloves: {
    id: "gloves", slug: tt("bokshandschoenen", "boxing-gloves"), name: tt("Bokshandschoenen", "Boxing gloves"), one: tt("Custom bokshandschoenen", "Custom boxing gloves"), model: "glove-demo", base: 12995,
    parts: { top: tt("Bovenkant", "Top"), thumb: tt("Duim", "Thumb"), palm: tt("Handpalm", "Palm"), wrist: tt("Pols", "Wrist"), cuff: tt("Manchet", "Cuff"), piping: tt("Bies", "Piping"), stitch: tt("Stiksels", "Stitching"), laces: tt("Veters", "Laces"), strap: tt("Klittenband", "Velcro strap"), lining: tt("Binnenvoering", "Lining") },
    fin: ["top", "thumb", "palm", "wrist", "cuff", "strap"],
    zones: { hand: { name: tt("Rug van de hand", "Back of the hand"), cm: 9.2, view: "front" }, wrist: { name: tt("Pols", "Wrist"), cm: 7.4, view: "front" }, thumb: { name: tt("Duim", "Thumb"), cm: 2.5, view: "thumb" } },
    materials: { leather: tt("Leer", "Leather"), microfiber: tt("Microvezel (vegan)", "Microfibre (vegan)") }, sizing: "oz", textZone: "wrist", flagZone: "thumb", logoZone: "hand", cam: [6.7, -0.28],
  },
  shorts: {
    id: "shorts", slug: tt("wedstrijdbroekjes", "boxing-shorts"), name: tt("Wedstrijdbroekjes", "Boxing shorts"), one: tt("Custom wedstrijdbroekje", "Custom boxing shorts"), model: "shorts-demo", base: 5995,
    parts: { front: tt("Voorkant", "Front"), back: tt("Achterkant", "Back"), side: tt("Zijpanelen", "Side panels"), waist: tt("Tailleband", "Waistband"), trim: tt("Zoomband", "Hem trim"), stitch: tt("Stiksels", "Stitching") },
    fin: ["front", "back", "side", "waist", "trim"], finName: { gloss: tt("Satijn", "Satin") },
    zones: { waist: { name: tt("Tailleband", "Waistband"), cm: 22, view: "front", aspect: 0.32 }, leg: { name: tt("Linkerpijp", "Left leg"), cm: 14, view: "front" }, legr: { name: tt("Rechterpijp", "Right leg"), cm: 14, view: "front" }, back: { name: tt("Achterkant", "Back"), cm: 22, view: "back", aspect: 0.62 } },
    materials: { satin: tt("Polyester satijn", "Polyester satin"), light: tt("Licht stretch", "Light stretch") }, sizing: "one", textZone: "waist", flagZone: "legr", logoZone: "leg", cam: [6.6, -0.17],
  },
  tracksuit: {
    id: "tracksuit", slug: tt("trainingspakken", "tracksuits"), name: tt("Trainingspakken", "Tracksuits"), one: tt("Custom trainingspak", "Custom tracksuit"), model: "tracksuit-demo", base: 15995,
    parts: { front: tt("Jack voorkant", "Jacket front"), back: tt("Jack achterkant", "Jacket back"), sleevel: tt("Linkermouw", "Left sleeve"), sleever: tt("Rechtermouw", "Right sleeve"), accent: tt("Kleurvlakken", "Colour blocks"), collar: tt("Kraag", "Collar"), zip: tt("Rits", "Zip"), ribs: tt("Boorden", "Cuffs"), legs: tt("Broekspijpen", "Trouser legs"), waist: tt("Tailleband", "Waistband"), side: tt("Zijpanelen", "Side panels"), stitch: tt("Stiksels", "Stitching") },
    fin: ["front", "back", "sleevel", "sleever", "accent", "collar", "legs", "waist", "side"], finName: { gloss: tt("Glans", "Sheen") },
    zones: { chest: { name: tt("Borst links", "Left chest"), cm: 12, view: "front" }, back: { name: tt("Rug", "Back"), cm: 27, view: "back" }, leg: { name: tt("Bovenbeen", "Thigh"), cm: 12, view: "front" } },
    materials: { shell: tt("Winddicht, mesh voering", "Windproof, mesh lining"), cotton: tt("Katoenmix", "Cotton blend") }, sizing: "two", textZone: "back", flagZone: "leg", logoZone: "chest", cam: [12.2, -0.37],
  },
  shirt: {
    id: "shirt", slug: tt("wedstrijdshirts", "competition-shirts"), name: tt("Wedstrijdshirts", "Competition shirts"), one: tt("Custom wedstrijdshirt", "Custom competition shirt"), model: "shirt-demo", base: 4995,
    parts: { front: tt("Voorkant", "Front"), back: tt("Achterkant", "Back"), side: tt("Zijpanelen", "Side panels"), trim: tt("Biezen", "Trim"), stitch: tt("Stiksels", "Stitching") },
    fin: ["front", "back", "side", "trim"], finName: { gloss: tt("Satijn", "Satin") },
    zones: { chest: { name: tt("Borst", "Chest"), cm: 29, view: "front" }, back: { name: tt("Rug", "Back"), cm: 29, view: "back" } },
    materials: { poly: tt("Ademend polyester", "Breathable polyester"), cotton: tt("Katoen", "Cotton") }, sizing: "one", textZone: "back", flagZone: "chest", logoZone: "chest", cam: [6.5, 1.07],
  },
  varsity: {
    id: "varsity", slug: tt("varsity-jackets", "varsity-jackets"), name: tt("Varsity jackets", "Varsity jackets"), one: tt("Custom varsity jacket", "Custom varsity jacket"), model: "varsity-demo", base: 17995,
    parts: { front: tt("Voorkant", "Front"), back: tt("Achterkant", "Back"), sleevel: tt("Linkermouw", "Left sleeve"), sleever: tt("Rechtermouw", "Right sleeve"), collar: tt("Kraag", "Collar"), ribs: tt("Boorden", "Ribbing"), stripe: tt("Strepen", "Stripes"), pockets: tt("Zakken", "Pockets"), snaps: tt("Drukknopen", "Snaps"), stitch: tt("Stiksels", "Stitching") },
    fin: ["sleevel", "sleever"],
    zones: { chest: { name: tt("Borst links", "Left chest"), cm: 14, view: "front" }, chestr: { name: tt("Borst rechts", "Right chest"), cm: 14, view: "front" }, back: { name: tt("Rug", "Back"), cm: 29, view: "back" } },
    materials: { wool: tt("Wolblend, kunstleren mouwen", "Wool blend, faux-leather sleeves") }, sizing: "one", textZone: "back", flagZone: "chestr", logoZone: "chest", cam: [7.8, 1.03],
  },
};

export const KINDS = ["logo", "word", "lockup", "text", "flag", "image", "patch"] as const;
export type Kind = (typeof KINDS)[number];
export type El = {
  id: string; zone: Zone; kind: Kind;
  x: number; y: number; scale: number; rot: number; color: string;
  text?: string; font?: string; flag?: string;
  image?: { name: string; w: number; h: number; vector: boolean; src?: string };
};
export type Design = {
  v: 1; product: CustomId; name: string; oz: number; closure: "lace" | "velcro"; size: Size; size2: Size; material: string;
  parts: Record<Part, { hex: string; finish: Finish }>; els: El[]; notes: string;
};
export const defOf = (d: Pick<Design, "product">) => CUSTOM[d.product];
/** 14 OZ, M, of jack M en broek L */
export const sizeText = (d: Design, l: "nl" | "en") => {
  const k = defOf(d).sizing;
  return k === "oz" ? `${d.oz} OZ` : k === "one" ? `${l === "nl" ? "maat" : "size"} ${d.size}` : l === "nl" ? `jack ${d.size}, broek ${d.size2}` : `jacket ${d.size}, trousers ${d.size2}`;
};

const uid = () => Math.random().toString(36).slice(2, 9);
export const newEl = (kind: El["kind"], zone: Zone, over: Partial<El> = {}): El => ({
  id: uid(), zone, kind, x: 0, y: 0, scale: kind === "text" ? 0.8 : 0.6, rot: 0, color: "#ffffff", ...over,
});

type P = Partial<Record<Part, string>>;
const blank = (product: CustomId, name: string, parts: Design["parts"], els: El[]): Design => ({ v: 1, product, name, oz: 14, closure: "lace", size: "M", size2: "M", material: Object.keys(CUSTOM[product].materials)[0], notes: "", parts, els });
const mk = (name: string, base: string, finish: Finish, p: P, logo: string): Design => blank("gloves", name, Object.fromEntries(Object.keys(CUSTOM.gloves.parts).map((k) => [k, {
  hex: p[k] ?? (k === "lining" ? "#121212" : k === "laces" ? "#eeece6" : base), finish: CUSTOM.gloves.fin.includes(k) ? finish : "matte",
}])), [newEl("logo", "hand", { color: logo, scale: 0.62 }), newEl("patch", "wrist", { scale: 0.78, y: 0.04, color: "#c9c9c9" })]);

/** Vier kleurstellingen die voor alle kleding gelden: basis, accent, detail. */
const WAYS: Record<string, [string, string, string, string]> = { black: ["Night Shift", "#121212", "#e6458c", "#eeece6"], red: ["Red Corner", "#b80f18", "#eeece6", "#121212"], beige: ["Erasmus", "#e2cf98", "#e6458c", "#121212"], grey: ["Ring Grey", "#121212", "#4a4f54", "#eeece6"], green: ["Rotterdam Green", "#0c7a45", "#eeece6", "#121212"], gold: ["Mountain Gold", "#121212", "#c98a16", "#eeece6"] };
function garment(product: CustomId, key: string): Design {
  const [name, a, b, c] = WAYS[key], gold = key === "gold", d = CUSTOM[product];
  const second: Record<string, string[]> = { shorts: ["side", "waist", "trim"], tracksuit: ["accent", "sleevel", "side"], shirt: ["side", "trim"], varsity: [] };
  const hex = (k: string) => product === "varsity"
    ? ({ sleevel: key === "gold" || key === "black" ? b : "#eeece6", sleever: key === "gold" || key === "black" ? b : "#eeece6", stripe: "#eeece6", pockets: "#eeece6", snaps: "#9b9d9f", stitch: a } as P)[k] ?? (key === "grey" ? "#4a4f54" : a)
    : second[product].includes(k) ? b : k === "stitch" ? c : k === "zip" ? "#9b9d9f" : a;
  const parts = Object.fromEntries(Object.keys(d.parts).map((k) => { const h = hex(k); return [k, { hex: h, finish: (d.fin.includes(k) ? (gold && h === b ? "metallic" : product === "shorts" ? "gloss" : "matte") : "matte") as Finish }]; }));
  const on = (bg: string) => (["#eeece6", "#e2cf98", "#c98a16"].includes(bg) ? "#121212" : "#eeece6"), tint = gold ? "#c98a16" : on(a);
  const els: Record<string, El[]> = {
    shorts: [newEl("word", "waist", { color: on(b), scale: 0.62 }), newEl("logo", "leg", { color: gold ? b : key === "grey" ? c : b, scale: 0.7 })],
    tracksuit: [newEl("lockup", "chest", { color: key === "beige" ? b : tint, scale: 0.8 }), newEl("logo", "back", { color: key === "beige" ? b : tint, scale: 0.5, y: 0.1 })],
    shirt: [newEl("logo", "chest", { color: gold ? b : key === "grey" ? c : b, scale: 0.36, y: 0.12 }), newEl("word", "back", { color: tint, scale: 0.7, y: 0.22 })],
    varsity: [newEl("logo", "chest", { color: "#eeece6", scale: 0.62 }), newEl("text", "back", { color: "#eeece6", text: "WAOAM", font: "Alfa Slab One", scale: 0.86, y: 0.12 })],
  };
  return blank(product, name, parts, els[product]);
}
const GLOVES: Record<string, () => Design> = {
  gold: () => mk("Mountain Gold", "#c98a16", "metallic", { piping: "#eeece6", stitch: "#c98a16" }, "#ffffff"),
  red: () => mk("Red Corner", "#b80f18", "gloss", { piping: "#121212", stitch: "#eeece6" }, "#ffffff"),
  white: () => mk("White Out", "#eeece6", "gloss", { piping: "#eeece6", stitch: "#9b9d9f" }, "#0b0b0b"),
  grey: () => mk("Ring Grey", "#4a4f54", "matte", { piping: "#f4747c", stitch: "#f4747c", laces: "#f4747c", lining: "#f4747c" }, "#f4747c"),
  black: () => mk("Night Shift", "#121212", "matte", { piping: "#e6458c", stitch: "#e6458c", thumb: "#e6458c" }, "#e6458c"),
  green: () => mk("Rotterdam Green", "#0c7a45", "gloss", { piping: "#eeece6", palm: "#eeece6", stitch: "#eeece6" }, "#eeece6"),
};
export const templates = (p: CustomId): Record<string, () => Design> => (p === "gloves" ? GLOVES : Object.fromEntries(Object.keys(WAYS).map((k) => [k, () => garment(p, k)])));
/** Naam van de vooraf gemaakte afbeelding bij een stijl. */
export const poster = (p: CustomId, k: string) => (p === "gloves" ? `lab-${k}` : `lab-${p}-${k}`);

/** Demopalet. De fabrikant moet namen, codes en leverbaarheid nog bevestigen. */
export const PALETTE: { code: string; nl: string; en: string; hex: string; metallic?: boolean }[] = [
  { code: "D-01", nl: "Zwart", en: "Black", hex: "#121212" }, { code: "D-02", nl: "Antraciet", en: "Anthracite", hex: "#4a4f54" },
  { code: "D-03", nl: "Grijs", en: "Grey", hex: "#9b9d9f" }, { code: "D-04", nl: "Wit", en: "White", hex: "#eeece6" },
  { code: "D-05", nl: "Beige", en: "Beige", hex: "#e2cf98" }, { code: "D-06", nl: "Bruin", en: "Brown", hex: "#6b3f22" },
  { code: "D-07", nl: "Rood", en: "Red", hex: "#b80f18" }, { code: "D-08", nl: "Koraal", en: "Coral", hex: "#f4747c" },
  { code: "D-09", nl: "Roze", en: "Pink", hex: "#e6458c" }, { code: "D-10", nl: "Oranje", en: "Orange", hex: "#f06a12" },
  { code: "D-11", nl: "Geel", en: "Yellow", hex: "#f4c414" }, { code: "D-12", nl: "Groen", en: "Green", hex: "#0c7a45" },
  { code: "D-13", nl: "Lichtblauw", en: "Light blue", hex: "#8cc4dc" }, { code: "D-14", nl: "Blauw", en: "Blue", hex: "#1746b8" },
  { code: "D-15", nl: "Marine", en: "Navy", hex: "#101f42" }, { code: "D-16", nl: "Paars", en: "Purple", hex: "#5a2a91" },
  { code: "M-01", nl: "Goud metallic", en: "Gold metallic", hex: "#c98a16", metallic: true },
  { code: "M-02", nl: "Zilver metallic", en: "Silver metallic", hex: "#b4b8bd", metallic: true },
  { code: "M-03", nl: "Roze metallic", en: "Pink metallic", hex: "#d9689c", metallic: true },
  { code: "M-04", nl: "Blauw metallic", en: "Blue metallic", hex: "#1f5fae", metallic: true },
];

// ---------- kleur
export const hexOk = (h: string) => /^#[0-9a-f]{6}$/i.test(h);
export const toRgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
export const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const M = Math.max(r, g, b), m = Math.min(r, g, b), c = M - m;
  const h = !c ? 0 : M === r ? ((g - b) / c + 6) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [h * 60, M ? c / M : 0, M / 255];
}
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return [f(5), f(3), f(1)];
}
function lab(hex: string) {
  const [r, g, b] = toRgb(hex).map((v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function nearest(hex: string) {
  const a = lab(hex);
  return PALETTE.filter((p) => !p.metallic || p.hex === hex).map((p) => { const b = lab(p.hex); return { ...p, dE: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) }; })
    .sort((x, y) => x.dE - y.dE)[0];
}
export const producible = (hex: string) => PALETTE.some((p) => p.hex === hex.toLowerCase());

// ---------- prijs (centen). VOORBEELDTARIEVEN: door IIBXNG vast te stellen.
export const RATES = { microfiber: -1000, metallicPart: 400, text: 750, flag: 600, image: 1200, extraLogo: 500 };
/** Evenveel IIBXNG-logo's als in de standaardstijl zijn inbegrepen. */
const freeLogos = (d: Design) => (d.product === "gloves" ? 1 : 2);
export type Line = { key: string; n: number; cents: number };
export function priceLines(d: Design): Line[] {
  const c = (k: El["kind"]) => d.els.filter((e) => e.kind === k).length;
  const logos = c("logo") + c("word") + c("lockup"), vis = visibleParts(d), met = defOf(d).fin.filter((p) => d.parts[p].finish === "metallic" && vis.includes(p)).length;
  return [
    { key: "base", n: 1, cents: defOf(d).base },
    { key: "microfiber", n: d.material === "microfiber" ? 1 : 0, cents: RATES.microfiber },
    { key: "metallicPart", n: met, cents: met * RATES.metallicPart },
    { key: "extraLogo", n: Math.max(0, logos - freeLogos(d)), cents: Math.max(0, logos - freeLogos(d)) * RATES.extraLogo },
    { key: "text", n: c("text"), cents: c("text") * RATES.text },
    { key: "flag", n: c("flag"), cents: c("flag") * RATES.flag },
    { key: "image", n: c("image"), cents: c("image") * RATES.image },
  ].filter((l) => l.n > 0);
}
export const price = (d: Design) => priceLines(d).reduce((s, l) => s + l.cents, 0);

// ---------- controle
export const dpi = (e: El, cm: number) => !e.image || e.image.vector ? Infinity : Math.round(e.image.w / ((e.scale * cm) / 2.54));
export type Issue = { level: "block" | "warn"; key: "dpi" | "dpiLow" | "outside" | "color" | "missing" | "emptyText"; ref: string };
export function check(d: Design): Issue[] {
  const out: Issue[] = [];
  for (const e of d.els) {
    const z = defOf(d).zones[e.zone], res = dpi(e, z.cm), asp = z.aspect ?? 1;
    const ref = e.text || e.image?.name || e.flag || e.kind;
    if (e.kind === "text" && !e.text?.trim()) out.push({ level: "block", key: "emptyText", ref: e.zone });
    if (e.kind === "image" && !e.image?.src) out.push({ level: "block", key: "missing", ref });
    if (res < 150) out.push({ level: "block", key: "dpi", ref });
    else if (res < 300) out.push({ level: "warn", key: "dpiLow", ref });
    if (Math.abs(e.x) + e.scale * 0.3 > 0.52 || Math.abs(e.y) + (e.scale * 0.2) / asp > 0.56) out.push({ level: "warn", key: "outside", ref });
  }
  for (const p of visibleParts(d)) if (!producible(d.parts[p].hex)) out.push({ level: "warn", key: "color", ref: p });
  return out;
}
export const visibleParts = (d: Design) => Object.keys(defOf(d).parts).filter((p) => d.product !== "gloves" || (d.closure === "lace" ? p !== "strap" : p !== "laces"));

// ---------- delen. Uploads gaan bewust niet mee in de code.
export function encode(d: Design) {
  const lean = { ...d, els: d.els.map((e) => (e.image ? { ...e, image: { ...e.image, src: undefined } } : e)) };
  const b = new TextEncoder().encode(JSON.stringify(lean));
  return btoa(Array.from(b, (c) => String.fromCharCode(c)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function decode(code: string): Design | null {
  try {
    const s = atob(code.trim().replace(/-/g, "+").replace(/_/g, "/"));
    return sanitize(JSON.parse(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)))));
  } catch { return null; }
}
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const pick = <T,>(v: unknown, list: readonly T[], d: T) => (list.includes(v as T) ? (v as T) : d);
/** Vertrouw nooit een ontwerp van buiten: alles wordt begrensd en gecontroleerd. */
export function sanitize(raw: unknown): Design | null {
  const r = raw as Design;
  if (!r || r.v !== 1 || typeof r.parts !== "object" || !Array.isArray(r.els)) return null;
  const product = pick(r.product, CUSTOM_IDS, "gloves"), def = CUSTOM[product], base = templates(product).black(), zones = Object.keys(def.zones); // oude ontwerpen hebben geen product: dat zijn handschoenen
  return {
    v: 1, product, name: String(r.name ?? "").slice(0, 40), oz: pick(r.oz, OUNCES, 14), closure: pick(r.closure, ["lace", "velcro"] as const, "lace"), size: pick(r.size, SIZES, "M"), size2: pick(r.size2, SIZES, "M"),
    material: pick(r.material, Object.keys(def.materials), base.material), notes: String(r.notes ?? "").slice(0, 500),
    parts: Object.fromEntries(Object.keys(def.parts).map((p) => {
      const q = r.parts?.[p];
      return [p, { hex: q && hexOk(q.hex) ? q.hex.toLowerCase() : base.parts[p].hex, finish: def.fin.includes(p) ? pick(q?.finish, FINISHES, "matte") : "matte" }];
    })),
    els: r.els.slice(0, 12).map((e) => ({
      id: uid(), zone: pick(e.zone, zones, def.logoZone), kind: pick(e.kind, KINDS, "logo"),
      x: num(e.x, -0.5, 0.5, 0), y: num(e.y, -0.5, 0.5, 0), scale: num(e.scale, 0.1, 1.2, 0.5), rot: num(e.rot, -180, 180, 0),
      color: hexOk(e.color) ? e.color : "#ffffff", text: e.text ? String(e.text).slice(0, 24) : undefined,
      font: pick(e.font, FONTS as readonly string[], FONTS[0]), flag: /^[a-z]{2}$/.test(e.flag ?? "") ? e.flag : undefined,
      image: e.image ? {
        name: String(e.image.name).slice(0, 80), w: num(e.image.w, 1, 2e4, 1), h: num(e.image.h, 1, 2e4, 1), vector: !!e.image.vector,
        src: /^data:image\/(png|jpeg);base64,/.test(e.image.src ?? "") ? e.image.src : undefined,
      } : undefined,
    })),
  };
}
