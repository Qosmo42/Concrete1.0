import type { Locale } from "./i18n";
type T = Record<Locale, string>;
export type Variant = { id: string; color: T; hex: string; hex2?: string; image: string; tags?: ("new" | "limited")[] };
export type Product = {
  id: string; name: string; type: T; cents: number; variants: Variant[]; sizeLabel: "weight" | "size"; sizes: string[];
  inStock: boolean; collections: string[]; blurb: T; specs: [T, T][]; advice?: T;
};
const t = (nl: string, en: string): T => ({ nl, en });

/** Producten en prijzen zoals op de huidige site. Een variant bepaalt altijd zelf zijn kleur én foto. */
export const PRODUCTS: Product[] = [
  {
    id: "pro-fight-gloves", name: "Pro Fight Gloves", type: t("Bokshandschoenen", "Boxing gloves"), cents: 8995, sizeLabel: "weight", sizes: ["12 OZ", "14 OZ", "16 OZ"], inStock: true,
    collections: ["boxing", "gloves"],
    variants: [
      { id: "gold", color: t("Goud", "Gold"), hex: "#c9932a", image: "gloves-gold", tags: ["limited"] },
      { id: "red", color: t("Rood", "Red"), hex: "#b5121b", image: "gloves-red" },
      { id: "white", color: t("Wit", "White"), hex: "#efeeea", image: "gloves-white" },
    ],
    blurb: t("Gebouwd voor de ring: premium leer, vulling in meerdere lagen en een anatomische pasvorm. Elke handschoen wordt met de hand afgewerkt.", "Built for the ring: premium leather, multi-layer padding and an anatomical fit. Every glove is finished by hand."),
    specs: [[t("Materiaal", "Material"), t("Premium leer", "Premium leather")], [t("Sluiting", "Closure"), t("Klittenband of veters", "Velcro or lace-up")], [t("Gebruik", "Use"), t("Sparring en wedstrijd", "Sparring and competition")]],
    advice: t("12 OZ voor zakwerk, 14 OZ voor allround training en sparring, 16 OZ voor zware sparring.", "12 OZ for bag work, 14 OZ for all-round training and sparring, 16 OZ for heavy sparring."),
  },
  {
    id: "the-tracksuit", name: "The Tracksuit", type: t("Trainingspak", "Tracksuit"), cents: 12995, sizeLabel: "size", sizes: ["S", "M", "L", "XL"], inStock: true,
    collections: ["apparel", "tracksuits", "new"],
    variants: [
      { id: "black-grey", color: t("Zwart en grijs", "Black and grey"), hex: "#141414", hex2: "#5b5d62", image: "tracksuit-black", tags: ["new"] },
      { id: "beige-pink", color: t("Beige en roze", "Beige and pink"), hex: "#e2cf98", hex2: "#e0559a", image: "tracksuit-beige", tags: ["new"] },
    ],
    blurb: t("Tweedelige set voor in en buiten de gym: licht, winddicht jack met rits en een bijpassende broek die naar onderen smaller loopt. Unisex.", "Two-piece set for in and out of the gym: a light windproof zip jacket with matching tapered trousers. Unisex."),
    specs: [[t("Materiaal", "Material"), t("Winddicht, mesh voering", "Windproof shell, mesh lining")], [t("Set", "Set"), t("Jack en broek", "Jacket and trousers")], [t("Pasvorm", "Fit"), t("Ruim, smal toelopend been", "Relaxed, tapered leg")]],
  },
  {
    id: "mountain-varsity", name: "Mountain Varsity", type: t("Jack", "Jacket"), cents: 14995, sizeLabel: "size", sizes: ["S", "M", "L", "XL"], inStock: true,
    collections: ["apparel", "jackets", "limited"],
    variants: [
      { id: "black", color: t("Zwart", "Black"), hex: "#111111", image: "varsity-black", tags: ["new", "limited"] },
      { id: "green", color: t("Groen", "Green"), hex: "#14945a", image: "varsity-green", tags: ["limited"] },
    ],
    blurb: t("Statement voor buiten de ring: romp van wolblend, kunstleren mouwen, chenille borstpatch en WAOAM-borduring op de rug. Gevoerd, met drukknopen.", "A statement outside the ring: wool-blend body, faux-leather sleeves, chenille chest patch and WAOAM embroidery on the back. Lined, with snap buttons."),
    specs: [[t("Materiaal", "Material"), t("Wolblend, kunstleren mouwen", "Wool blend, faux-leather sleeves")], [t("Afwerking", "Finish"), t("Chenille borduring", "Chenille embroidery")], [t("Pasvorm", "Fit"), t("Ruime varsity-fit", "Relaxed varsity fit")]],
  },
  {
    id: "waoam-tee", name: "WAOAM Tee", type: t("T-shirt", "T-shirt"), cents: 4495, sizeLabel: "size", sizes: ["S", "M", "L", "XL"], inStock: false,
    collections: ["apparel", "tshirts"],
    variants: [{ id: "white", color: t("Wit", "White"), hex: "#f3f3f3", image: "tee" }],
    blurb: t("De tee waar het voor IIBXNG mee begon: zwaar 240 grams biokatoen, boxy fit en de kenmerkende borstdruk.", "The tee that started it all for IIBXNG: heavy 240 gsm organic cotton, boxy fit and the signature chest print."),
    specs: [[t("Materiaal", "Material"), t("240 grams biokatoen", "240 gsm organic cotton")], [t("Print", "Print"), t("WAOAM-borstdruk", "WAOAM chest print")], [t("Pasvorm", "Fit"), t("Boxy", "Boxy")]],
  },
];

export type Collection = { id: string; slug: T; name: T; intro: T; seo: T; group: "main" | "boxing" | "apparel" };
export const COLLECTIONS: Collection[] = [
  { id: "boxing", group: "main", slug: t("boxing", "boxing"), name: t("Boxing", "Boxing"), seo: t("Premium boksmateriaal", "Premium boxing equipment"), intro: t("Gear voor training, sparring en wedstrijd.", "Gear for training, sparring and fight night.") },
  { id: "apparel", group: "main", slug: t("apparel", "apparel"), name: t("Apparel", "Apparel"), seo: t("Bokskleding en streetwear", "Boxing apparel and streetwear"), intro: t("Cut for the ring, worn everywhere.", "Cut for the ring, worn everywhere.") },
  { id: "new", group: "main", slug: t("new-drops", "new-drops"), name: t("New Drops", "New Drops"), seo: t("Nieuwe drops", "New drops"), intro: t("De nieuwste releases van IIBXNG.", "The latest IIBXNG releases.") },
  { id: "limited", group: "main", slug: t("limited-editions", "limited-editions"), name: t("Limited Editions", "Limited Editions"), seo: t("Limited boksgear en jackets", "Limited boxing gear and jackets"), intro: t("Kleine oplages. Op is op, deze kleuren komen niet terug.", "Small runs. Once they are gone, these colourways do not return.") },
  { id: "gloves", group: "boxing", slug: t("bokshandschoenen", "boxing-gloves"), name: t("Bokshandschoenen", "Boxing Gloves"), seo: t("Bokshandschoenen kopen", "Buy boxing gloves"), intro: t("Premium leer, met de hand afgewerkt, in 12, 14 en 16 ounce.", "Premium leather, finished by hand, in 12, 14 and 16 ounce.") },
  { id: "competition", group: "boxing", slug: t("wedstrijdkleding", "competition-wear"), name: t("Wedstrijdkleding", "Competition Wear"), seo: t("Bokstenues op maat", "Custom boxing teamwear"), intro: t("Tenues voor de ring, ook in clubkleuren.", "Kits for the ring, also in club colours.") },
  { id: "shorts", group: "boxing", slug: t("boksbroekjes", "boxing-shorts"), name: t("Boksbroekjes", "Boxing Shorts"), seo: t("Boksbroekjes", "Boxing shorts"), intro: t("Broekjes voor training en wedstrijd.", "Shorts for training and competition.") },
  { id: "accessories", group: "boxing", slug: t("accessoires", "accessories"), name: t("Accessoires", "Accessories"), seo: t("Boksaccessoires", "Boxing accessories"), intro: t("Bandages, springtouwen, petten en tassen.", "Hand wraps, skipping ropes, caps and bags.") },
  { id: "tracksuits", group: "apparel", slug: t("trainingspakken", "tracksuits"), name: t("Trainingspakken", "Tracksuits"), seo: t("Trainingspakken voor boksers", "Boxing tracksuits"), intro: t("Winddichte sets, van de ring tot de straat.", "Windproof sets, from the ring to the street.") },
  { id: "jackets", group: "apparel", slug: t("jacks", "jackets"), name: t("Jacks", "Jackets"), seo: t("Varsity jackets", "Varsity jackets"), intro: t("Varsity jackets met chenille borduring.", "Varsity jackets with chenille embroidery.") },
  { id: "tshirts", group: "apparel", slug: t("t-shirts", "t-shirts"), name: t("T-shirts", "T-shirts"), seo: t("Boks T-shirts", "Boxing T-shirts"), intro: t("Zwaar katoen met de WAOAM-borstdruk.", "Heavy cotton with the WAOAM chest print.") },
  { id: "hoodies", group: "apparel", slug: t("hoodies", "hoodies"), name: t("Hoodies", "Hoodies"), seo: t("Boks hoodies", "Boxing hoodies"), intro: t("Hoodies voor voor en na de training.", "Hoodies for before and after training.") },
];
export const product = (id: string) => PRODUCTS.find((p) => p.id === id);
export const inCollection = (c: string) => PRODUCTS.flatMap((p) => p.variants
  .filter((v) => p.collections.includes(c) || (c === "limited" && v.tags?.includes("limited")) || (c === "new" && v.tags?.includes("new")))
  .map((v) => ({ p, v })));
export const allItems = () => PRODUCTS.flatMap((p) => p.variants.map((v) => ({ p, v })));
export const FREE_FROM = 7500;
export const SHIP_TO = ["NL", "BE"] as const;
export const MAIL = "infoiibxng@gmail.com";
