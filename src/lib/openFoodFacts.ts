import type { FoodItem } from "../types";
import { makeId } from "./date";
import { parseNum, round1 } from "./macros";

export interface OffParsedProduct {
  name: string;
  brand?: string;
  barcode?: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  defaultGrams: number;
}

function readNum(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = obj[k];
    if (v === undefined || v === null || v === "") continue;
    const n = parseNum(v);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

export function parseOffProduct(raw: unknown): OffParsedProduct | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const rawName =
    (typeof p.product_name === "string" && p.product_name.trim()) ||
    (typeof p.product_name_en === "string" && p.product_name_en.trim()) ||
    (typeof p.product_name_no === "string" && p.product_name_no.trim()) ||
    (typeof p.generic_name === "string" && p.generic_name.trim()) ||
    "";

  if (!rawName) return null;

  const nutriments = (p.nutriments && typeof p.nutriments === "object"
    ? p.nutriments
    : {}) as Record<string, unknown>;

  let kcal = readNum(nutriments, ["energy-kcal_100g", "energy-kcal_value", "energy-kcal"]);
  if (kcal === null) {
    const kj = readNum(nutriments, ["energy-kj_100g", "energy_100g"]);
    if (kj !== null) {
      kcal = kj / 4.184;
    }
  }

  const protein = readNum(nutriments, ["proteins_100g", "proteins_value", "proteins"]) ?? 0;
  const carbs = readNum(nutriments, ["carbohydrates_100g", "carbohydrates_value", "carbohydrates"]) ?? 0;
  const fat = readNum(nutriments, ["fat_100g", "fat_value", "fat"]) ?? 0;

  if (kcal === null) {
    kcal = protein * 4 + carbs * 4 + fat * 9;
  }

  const servingQty = readNum(p, ["serving_quantity"]);
  const defaultGrams = servingQty && servingQty >= 5 && servingQty <= 1500 ? Math.round(servingQty) : 100;

  const brand = typeof p.brands === "string" && p.brands.trim() ? p.brands.split(",")[0].trim() : undefined;
  const barcode = typeof p.code === "string" && p.code.trim() ? p.code.trim() : undefined;

  return {
    name: rawName,
    brand,
    barcode,
    kcalPer100g: Math.round(kcal),
    proteinPer100g: round1(protein),
    carbsPer100g: round1(carbs),
    fatPer100g: round1(fat),
    defaultGrams,
  };
}

export function offToFoodItem(parsed: OffParsedProduct): FoodItem {
  return {
    id: makeId("food"),
    name: parsed.brand && !parsed.name.toLowerCase().includes(parsed.brand.toLowerCase())
      ? `${parsed.brand} ${parsed.name}`
      : parsed.name,
    brand: parsed.brand,
    barcode: parsed.barcode,
    kcalPer100g: parsed.kcalPer100g,
    proteinPer100g: parsed.proteinPer100g,
    carbsPer100g: parsed.carbsPer100g,
    fatPer100g: parsed.fatPer100g,
    defaultGrams: parsed.defaultGrams,
    source: "barcode",
    updatedAt: new Date().toISOString(),
  };
}

export async function lookupBarcode(barcode: string): Promise<OffParsedProduct | null> {
  const clean = barcode.replace(/\s+/g, "");
  if (!clean) return null;
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json?fields=code,product_name,product_name_en,product_name_no,generic_name,brands,nutriments,serving_quantity`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`Open Food Facts returned HTTP ${res.status}`);
  }
  const json = (await res.json()) as { status?: number; product?: unknown };
  if (!json || json.status === 0 || !json.product) return null;
  const parsed = parseOffProduct(json.product);
  if (parsed && !parsed.barcode) parsed.barcode = clean;
  return parsed;
}

export async function searchOpenFoodFacts(query: string): Promise<OffParsedProduct[]> {
  const clean = query.trim();
  if (!clean) return [];
  const params = new URLSearchParams({
    search_terms: clean,
    search_simple: "1",
    action: "process",
    json: "1",
    page_size: "12",
    fields: "code,product_name,product_name_en,product_name_no,generic_name,brands,nutriments,serving_quantity",
  });
  const res = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Open Food Facts search failed (HTTP ${res.status})`);
  }
  const json = (await res.json()) as { products?: unknown[] };
  if (!Array.isArray(json.products)) return [];
  const out: OffParsedProduct[] = [];
  for (const item of json.products) {
    const parsed = parseOffProduct(item);
    if (parsed) out.push(parsed);
  }
  return out;
}
