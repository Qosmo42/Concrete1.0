import { PRODUCTS, type HProduct } from "./hadana-data";

export type { HProduct };
export const ALL = PRODUCTS.filter((p) => p.stock && p.images.length);

export const fmt = (n: number) => new Intl.NumberFormat("de-DE").format(n);
export const bySlug = (slug: string) => ALL.find((p) => p.slug === slug);
export const bestSellers = () => ALL.filter((p) => p.best);

/** Shop sections. `parts` is the catch-all segment list under /hadana/shop */
export const SECTIONS = [
  { parts: ["fragrances", "men"], category: "fragrance", gender: "men", title: "Men’s Fragrances", note: "Inspired by nature, woody fragrances are earthy and warm." },
  { parts: ["fragrances", "women"], category: "fragrance", gender: "women", title: "Women’s Fragrances", note: "Soft florals, sweet gourmands and long-lasting signatures." },
  { parts: ["accessories", "men"], category: "accessory", gender: "men", title: "Men’s Accessories", note: "Life is not perfect but your accessories can be." },
  { parts: ["accessories", "women"], category: "accessory", gender: "women", title: "Women’s Accessories", note: "Fine pieces to elevate the everyday." },
  { parts: ["purses"], category: "purse", gender: null, title: "Purses", note: "Bags are like chips you can’t have one." },
] as const;

export const sectionFor = (parts: string[]) => SECTIONS.find((s) => s.parts.join("/") === parts.join("/"));
export const productsFor = (s: (typeof SECTIONS)[number]) =>
  ALL.filter((p) => p.category === s.category && (s.gender === null || p.gender === s.gender));
export const shopHref = (parts: readonly string[]) => `/hadana/shop/${parts.join("/")}`;
