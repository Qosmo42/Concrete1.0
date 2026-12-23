import type { CoachSuggestion, LabelScanResult, MacroTargets } from "../types";
import { parseNum, round1 } from "./macros";

const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function toNum(v: unknown, fallback = 0): number {
  const n = parseNum(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function extractGeminiText(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    throw new Error("Empty response from Gemini.");
  }
  const p = payload as {
    error?: { message?: string };
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  if (p.error?.message) {
    throw new Error(p.error.message);
  }
  const text = p.candidates?.[0]?.content?.parts
    ?.filter((part) => !part.thought)
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
  if (!text) {
    throw new Error("Gemini returned no text.");
  }
  return text;
}

export function parseLabelScanResponse(rawText: string): LabelScanResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFence(rawText));
  } catch {
    throw new Error("Could not parse nutrition label JSON from Gemini.");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Unexpected nutrition label response format.");
  }
  const obj = parsed as Record<string, unknown>;
  const productName =
    typeof obj.productName === "string" && obj.productName.trim()
      ? obj.productName.trim()
      : "Scanned Food";

  const proteinPer100g = round1(toNum(obj.proteinPer100g));
  const carbsPer100g = round1(toNum(obj.carbsPer100g));
  const fatPer100g = round1(toNum(obj.fatPer100g));
  let kcalPer100g = Math.round(toNum(obj.kcalPer100g));
  if (kcalPer100g === 0 && (proteinPer100g > 0 || carbsPer100g > 0 || fatPer100g > 0)) {
    kcalPer100g = Math.round(proteinPer100g * 4 + carbsPer100g * 4 + fatPer100g * 9);
  }
  const rawServing = Math.round(toNum(obj.servingGrams, 100));
  const servingGrams = rawServing >= 5 && rawServing <= 2000 ? rawServing : 100;

  return {
    productName,
    kcalPer100g,
    proteinPer100g,
    carbsPer100g,
    fatPer100g,
    servingGrams,
  };
}

export function parseCoachResponse(rawText: string): CoachSuggestion[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFence(rawText));
  } catch {
    throw new Error("Could not parse coach suggestions from Gemini.");
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).suggestions)
      ? ((parsed as Record<string, unknown>).suggestions as unknown[])
      : null;

  if (!list || list.length === 0) {
    throw new Error("Gemini returned no meal suggestions.");
  }

  const out: CoachSuggestion[] = [];
  for (const item of list.slice(0, 3)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name = typeof o.name === "string" ? o.name.trim() : "";
    if (!name) continue;
    const portion = typeof o.portion === "string" && o.portion.trim() ? o.portion.trim() : "1 serving";
    const grams = Math.max(10, Math.round(toNum(o.grams, 100)));
    const protein = round1(toNum(o.protein));
    const carbs = round1(toNum(o.carbs));
    const fat = round1(toNum(o.fat));
    let kcal = Math.round(toNum(o.kcal));
    if (kcal === 0 && (protein > 0 || carbs > 0 || fat > 0)) {
      kcal = Math.round(protein * 4 + carbs * 4 + fat * 9);
    }
    const reason =
      typeof o.reason === "string" && o.reason.trim()
        ? o.reason.trim()
        : "Fits your remaining calories and macros.";
    out.push({ name, portion, grams, kcal, protein, carbs, fat, reason });
  }

  if (out.length === 0) {
    throw new Error("Gemini suggestions were missing food names.");
  }
  return out;
}

export async function scanNutritionLabel(
  apiKey: string,
  base64Jpeg: string
): Promise<LabelScanResult> {
  const key = apiKey.trim();
  if (!key) throw new Error("Add your Gemini API key in Settings first.");

  const prompt = [
    "Read this nutrition facts label carefully.",
    "The label may be in Norwegian (Næringsinnhold, Energi kJ/kcal, Fett, hvorav mettede, Karbohydrater, hvorav sukkerarter, Kostfiber, Protein, Salt), Lithuanian (Maistinė vertė, Energinė vertė, Riebalai, Angliavandeniai, Baltymai), Swedish, Danish, German or another EU language.",
    "Use the per 100 g (pr. 100 g) column. Numbers may use a decimal comma: 6,5 g means 6.5.",
    "Use total Karbohydrater/carbohydrates (not the sugars sub-line) and total Fett/fat (not saturated).",
    "productName must be short and readable in English: translate generic words, keep brand names.",
    "Return ONLY valid JSON with these exact keys:",
    "{",
    '  "productName": "short product name if visible, else Scanned Food",',
    '  "kcalPer100g": number,',
    '  "proteinPer100g": number,',
    '  "carbsPer100g": number,',
    '  "fatPer100g": number,',
    '  "servingGrams": number (typical serving in grams if shown, else 100)',
    "}",
    "If the label only shows kJ, convert kJ to kcal by dividing by 4.184.",
    "If the label only shows per serving, convert to per 100g using the serving weight.",
  ].filter((line, idx, arr) => line !== "" || (idx > 0 && arr[idx - 1] !== "")).join("\n");

  const res = await fetch(GEMINI_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: "image/jpeg", data: base64Jpeg } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    }),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (payload as { error?: { message?: string } } | null)?.error?.message ||
      `Gemini request failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }
  return parseLabelScanResponse(extractGeminiText(payload));
}

export interface FoodCoachInput {
  remaining: MacroTargets;
  targets: MacroTargets;
  consumed: MacroTargets;
  localTime: string;
  timeOfDay: string; // meal slot from getMealSlot
  loggedFoods?: string[];
  dayMode?: "training" | "off";
  fightSessions?: string[];
  note?: string;
  /** Calories-only mode: no protein/carb/fat goals. */
  caloriesOnly?: boolean;
  nutritionGoal?: "cut" | "maintain" | "bulk" | "custom";
  weightKg?: number;
  heightCm?: number;
}

const SLOT_RULES: Record<string, string> = {
  Morning: "Breakfast only: realistic Norwegian breakfast options (havregryn/porridge, skyr or yoghurt with berries, eggs, brødskive/knekkebrød with pålegg). No dinner dishes.",
  "Midday/Lunch": "A real lunch or post-workout meal (e.g. chicken/fish/egg with rice, potatoes, wraps, salads, matpakke). Proper food, not just snacks.",
  "Afternoon/Dinner": "A real dinner or post-workout meal (e.g. kyllingfilet, laks, kjøttdeig, potatoes, rice, pasta, vegetables).",
  Evening: "Lighter, easy-to-digest food: small protein-led plates or snacks. No big heavy or greasy meals.",
  "Late night": "Late night, close to sleep: ONLY light, sleep-friendly, low-sugar, low-fat, slow-digesting protein (cottage cheese, skyr, kvarg/quark, Kesam, a boiled egg, a glass of milk). NEVER heavy meals, fried or greasy food, sweets, desserts, juice, energy drinks, coffee or anything with caffeine.",
};

export function buildCoachPrompt(input: FoodCoachInput): string {
  const r = input.remaining;
  const gaps = [
    { name: "protein", pct: input.targets.protein > 0 ? r.protein / input.targets.protein : 0 },
    { name: "carbs", pct: input.targets.carbs > 0 ? r.carbs / input.targets.carbs : 0 },
    { name: "fat", pct: input.targets.fat > 0 ? r.fat / input.targets.fat : 0 },
  ].sort((x, y) => y.pct - x.pct);
  const behind = gaps[0].pct > 0 ? gaps[0].name : "none";
  const logged = (input.loggedFoods ?? []).map((f) => f.trim()).filter(Boolean);
  const kcalLeft = Math.max(0, r.kcal);
  return [
    "You are a practical nutrition coach. Reply in English.",
    `Local time: ${input.localTime}. Meal slot: ${input.timeOfDay}.`,
    `Rule for this slot (strict): ${SLOT_RULES[input.timeOfDay] ?? SLOT_RULES.Evening}`,
    ...(input.caloriesOnly
      ? [
          `Remaining today: ${r.kcal} kcal (target ${input.targets.kcal} kcal). The user tracks calories only: there are no protein, carb or fat goals, so do not mention macro targets.`,
          `Every suggestion must be at most ${kcalLeft} kcal. Pick filling, sensible food for the time of day.`,
        ]
      : [
          `Remaining today: ${r.kcal} kcal, ${r.protein}g protein, ${r.carbs}g carbs, ${r.fat}g fat (targets ${input.targets.kcal} kcal, ${input.targets.protein}P/${input.targets.carbs}C/${input.targets.fat}F).`,
          `Macro furthest behind target: ${behind}. Prioritise it in every suggestion.`,
          `Every suggestion must be at most ${kcalLeft} kcal and must not push any macro far past its remaining amount.`,
        ]),
    input.nutritionGoal
      ? `Goal: ${({ cut: "Cut (fat loss, keep protein high)", maintain: "Maintain", bulk: "Bulk (muscle gain)", custom: "Custom" } as const)[input.nutritionGoal]}.`
      : "",
    input.weightKg || input.heightCm
      ? `Body: ${[input.weightKg ? `${input.weightKg} kg` : "", input.heightCm ? `${input.heightCm} cm` : ""].filter(Boolean).join(", ")}.`
      : "",
    input.dayMode ? `Day type: ${input.dayMode === "training" ? "Training Day" : "Off Day"}.` : "",
    input.fightSessions && input.fightSessions.length > 0
      ? `Fight / conditioning logged today: ${input.fightSessions.join("; ")}. Factor this training load into recovery.`
      : "",
    logged.length ? `Already eaten today (do not repeat these foods): ${logged.join("; ")}.` : "Nothing logged yet today.",
    input.note?.trim() ? `User note: "${input.note.trim()}"` : "User note: none.",
    "",
    "Give 3 concrete options with realistic portions, using foods easily bought at Kiwi, Rema 1000, Coop, Extra or Spar.",
    input.caloriesOnly
      ? "Each reason: one short plain sentence (max 14 words) naming why it fits the slot and the calories left."
      : "Each reason: one short plain sentence (max 14 words) naming why it fits the slot and the macros.",
    "Return ONLY valid JSON:",
    '{ "suggestions": [ { "name": "Food or combo", "portion": "e.g. 200g tub + 1 small banana", "grams": 280, "kcal": 240, "protein": 22, "carbs": 31, "fat": 2, "reason": "..." } ] }',
  ].join("\n");
}

export async function askFoodCoach(apiKey: string, input: FoodCoachInput): Promise<CoachSuggestion[]> {
  const key = apiKey.trim();
  if (!key) throw new Error("Add your Gemini API key in Settings first.");
  const prompt = buildCoachPrompt(input);

  const res = await fetch(GEMINI_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.4,
      },
    }),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (payload as { error?: { message?: string } } | null)?.error?.message ||
      `Gemini request failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }
  return parseCoachResponse(extractGeminiText(payload));
}

export type MealItemBasis = "raw" | "dry" | "cooked" | "est";

export interface MealItem {
  name: string;
  grams: number;
  basis: MealItemBasis;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

export interface MealScanResult {
  mealTitle: string;
  items: MealItem[];
}

export function parseMealResponse(rawText: string): MealScanResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFence(rawText));
  } catch {
    throw new Error("Could not parse the meal breakdown from Gemini.");
  }
  const obj = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: MealItem[] = [];
  for (const it of rawItems) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const name = typeof o.name === "string" ? o.name.trim() : "";
    const grams = Math.round(toNum(o.grams));
    if (!name || grams <= 0) continue;
    const b = typeof o.basis === "string" ? o.basis.toLowerCase().replace(".", "") : "";
    const basis: MealItemBasis = b === "raw" || b === "dry" || b === "cooked" ? b : "est";
    const proteinPer100g = round1(toNum(o.proteinPer100g));
    const carbsPer100g = round1(toNum(o.carbsPer100g));
    const fatPer100g = round1(toNum(o.fatPer100g));
    let kcalPer100g = Math.round(toNum(o.kcalPer100g));
    if (kcalPer100g === 0) kcalPer100g = Math.round(proteinPer100g * 4 + carbsPer100g * 4 + fatPer100g * 9);
    items.push({ name, grams, basis, kcalPer100g, proteinPer100g, carbsPer100g, fatPer100g });
  }
  if (items.length === 0) throw new Error("Gemini found no food items in this photo. Try a clearer, top-down shot.");
  const mealTitle = typeof obj.mealTitle === "string" && obj.mealTitle.trim() ? obj.mealTitle.trim() : "Meal";
  return { mealTitle, items };
}

export async function scanMealPhoto(apiKey: string, base64Jpeg: string, note: string): Promise<MealScanResult> {
  const key = apiKey.trim();
  if (!key) throw new Error("Add your Gemini API key in Settings first.");
  const n = note.trim();
  const prompt = [
    "You are a precise nutrition estimator. Look at this photo of a meal.",
    "Break the meal into individual food items (e.g. chicken breast, white rice, broccoli, cooking oil, sauce). Include oil/butter/sauce when it is stated or clearly visible.",
    n
      ? `User note (authoritative): "${n}". Strictly use every weight in the note. If a weight is marked raw, use RAW per-100g values for that food; if dry/uncooked, use DRY per-100g values (e.g. dry rice ~360 kcal/100g, not cooked ~130); if cooked, use cooked values. Mark basis accordingly. Items in the note that are not visible still count. For visible items without a weight, estimate grams and mark basis "est".`
      : "No note given: estimate realistic grams for each visible component as served (cooked) and mark basis \"est\".",
    "Raw and dry values differ a lot from cooked. Reference per 100 g: chicken breast RAW 120 kcal, 22.5 P, 0 C, 2.6 F (cooked 165 kcal, 31 P); salmon RAW 208 kcal, 20 P, 13 F; minced beef 10% RAW 176 kcal, 20 P, 10 F; white rice DRY 360 kcal, 6.7 P, 79 C (cooked 130); pasta DRY 360 kcal, 13 P, 72 C (cooked 158); oats DRY 375 kcal, 13 P, 60 C, 7 F; potato RAW 77 kcal, 17 C; olive oil 884 kcal, 100 F.",
    "Double-check each item: basis raw means raw-food values, never cooked values.",
    "Use standard nutrition database values (USDA / Norwegian Matvaretabellen). Reply in English.",
    "Return ONLY valid JSON:",
    '{ "mealTitle": "short English title", "items": [ { "name": "Chicken breast", "grams": 200, "basis": "raw" | "dry" | "cooked" | "est", "kcalPer100g": 0, "proteinPer100g": 0, "carbsPer100g": 0, "fatPer100g": 0 } ] }',
  ].join("\n");
  const res = await fetch(GEMINI_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: "image/jpeg", data: base64Jpeg } }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    }),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (payload as { error?: { message?: string } } | null)?.error?.message || `Gemini request failed (HTTP ${res.status}).`;
    throw new Error(msg);
  }
  return parseMealResponse(extractGeminiText(payload));
}

export async function lookupFoodMacrosWithAI(
  apiKey: string,
  foodQuery: string,
  defaultGrams = 100
): Promise<LabelScanResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error("Add your Gemini API key in Settings first.");
  }
  const cleanQuery = foodQuery.trim();
  if (!cleanQuery) {
    throw new Error("Enter a food name to look up.");
  }

  const prompt = [
    "You are a nutrition database assistant. Estimate standard nutrition values PER 100 GRAMS for the requested food.",
    `Food: "${cleanQuery}"`,
    "If the food specifies a portion in grams (e.g. '100g raw chicken breast'), return that as servingGrams; otherwise return " +
      `${Math.max(1, Math.round(defaultGrams))}.`,
    "Return ONLY valid JSON with these exact keys (no markdown fences, no commentary):",
    "{",
    '  "productName": "clean food name without the gram amount",',
    '  "kcalPer100g": 0,',
    '  "proteinPer100g": 0,',
    '  "carbsPer100g": 0,',
    '  "fatPer100g": 0,',
    '  "servingGrams": 100',
    "}",
  ].join("\n");

  const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(cleanKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
  });

  const payload = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const errMsg =
      (payload as { error?: { message?: string } } | null)?.error?.message ||
      `Gemini request failed (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  const rawText = extractGeminiText(payload);
  return parseLabelScanResponse(rawText);
}
