export type SkinType = "dry" | "oily" | "combination" | "normal";
export type Concern =
  | "acne" | "spots" | "dullness" | "dehydration" | "pores" | "lines" | "barrier";
export type Step = "cleanser" | "toner" | "treatment" | "moisturiser" | "sunscreen";
export type Slot = "am" | "pm";

/** Things the safety rules look for. */
export type Flag =
  | "retinoid" | "acid" | "benzoyl" | "tranexamic" | "fragrance";

export type StoreId = "amazon" | "flipkart" | "myntra" | "nykaa" | "tira";
/** "checked": read from the store by scripts/check-prices.mjs. "search": last seen in search results, unconfirmed. */
export interface Offer { store: StoreId; price: number; url: string; how: "checked" | "search" }

export interface Product {
  id: string;
  brand: string;
  name: string;
  step: Step;
  /** The shelf it sat on in the original product list. */
  shelf: string;
  slots: Slot[];
  skin: SkinType[];
  concerns: Concern[];
  flags: Flag[];
  /** Youngest age this is offered to. Nothing is offered under 12. */
  minAge: 5 | 12 | 16 | 20;
  /** Offered to children aged 5 to 11. "only": kids' results only. "also": suits adults too. */
  kids?: "only" | "also";
  ingredients: { name: string; does: string }[];
  purpose: string;
  howTo: string;
  /** Approximate MRP in rupees. null = no Indian price could be confirmed. */
  price: number | null;
  size: string;
  /** "listed": seen on an Indian retailer or brand page in Dec 2026. "estimate": not confirmed. */
  priceBasis: "listed" | "estimate" | "unknown";
  /** Checked offers first, cheapest first. Filled in from prices.json. */
  offers?: Offer[];
  /** "founder": from the original list. "added": bestseller added during the build. */
  origin: "founder" | "added";
  /** Optional real photo, e.g. "/products/plum-green-tea-toner.jpg". */
  image?: string;
}
