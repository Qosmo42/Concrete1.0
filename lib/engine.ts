import { catalogue } from "./catalogue";
import { labelFor, type Answers } from "./questions";
import type { Concern, Product, Slot, Step } from "./types";

/**
 * THE RECOMMENDATION ENGINE. The only one. Pure rules, no AI and no randomness:
 * the same answers always give the same routine.
 *
 *   1. Safety rules remove products outright.
 *   2. The rest are scored against skin type and concerns.
 *   3. The best-scoring set that fits the budget wins.
 *   4. Habits decide how many steps we suggest at all.
 */

export interface Pick {
  product: Product;
  reasons: string[];
  swaps: { product: Product; kind: "saver" | "upgrade"; difference: number }[];
}
export interface RoutineStep { step: Step | "rinse"; title: string; pick?: Product; note: string }
export interface Habit { id: string; label: string; level: 1 | 2 | 3; seen: string; tryThis: string | null }
export interface Result {
  kid: boolean;
  headline: string;
  summary: string;
  skin: { type: string | null; concerns: string[] };
  verdict: { kind: "lifestyle" | "routine" | "both" | "none"; title: string; text: string };
  habits: Habit[];
  niceToHave: string[];
  picks: Pick[];
  optional: { product: Product; reason: string }[];
  routine: Record<Slot, RoutineStep[]>;
  budget: { cap: number | null; total: number; left: number | null; over: boolean; hasEstimates: boolean };
  ingredients: { name: string; does: string; foundIn: string[] }[];
  precautions: string[];
}

const CAP: Record<string, number | null> = { b1000: 1000, b2000: 2000, b4000: 4000, any: null };
const AGE_FLOOR: Record<Answers["age"], number> = { a5: 5, a12: 12, a16: 16, a20: 20, a31: 31, a51: 51 };
const CONCERN_WEIGHT = [3, 2.2, 1.6];
const CONCERN_WORDS: Record<Concern, string> = {
  acne: "breakouts", spots: "dark spots", dullness: "dullness", dehydration: "dehydration",
  pores: "visible pores", lines: "fine lines", barrier: "redness and irritation",
};

interface Ctx { a: Answers; age: number; concerns: Concern[]; careful: boolean; has: (s: string) => boolean }

// ── 1. Safety: these are hard stops, never traded off against score or price ──
export function isSafe(p: Product, c: Ctx): boolean {
  if (c.age < 12 || p.minAge > c.age) return false;
  const f = (x: Product["flags"][number]) => p.flags.includes(x);
  const strong = f("retinoid") || f("acid") || f("benzoyl");
  if ((c.has("pregnant") || c.has("private")) && (strong || f("tranexamic"))) return false;
  if ((c.has("prescription") || c.has("private")) && strong) return false;
  if (c.has("sensitive") && (strong || f("fragrance"))) return false;
  if ((c.has("fragrance") || c.has("private")) && f("fragrance")) return false;
  if (c.a.exfoliate === "everyday" && (f("acid") || f("retinoid"))) return false;
  // A strong vitamin A is only worth it for someone who asked about lines.
  if (f("retinoid") && !c.concerns.includes("lines")) return false;
  return !c.a.skinType || p.skin.includes(c.a.skinType);
}

// ── 2. Score ──
function score(p: Product, c: Ctx): number {
  let s = 1;
  c.concerns.forEach((k, i) => { if (p.concerns.includes(k)) s += CONCERN_WEIGHT[i] ?? 1; });
  if (p.skin.length < 4) s += 0.5; // made for this skin type rather than everyone
  if (c.a.skinType === "dry" && p.concerns.includes("dehydration")) s += 0.6;
  if (c.a.skinType === "oily" && p.concerns.includes("pores")) s += 0.4;
  if (c.careful && p.concerns.includes("barrier")) s += 1;
  return s - (p.price ?? 1500) / 4000; // between equals, the kinder price wins
}

const clash = (x: Product | null, y: Product | null) => {
  const strong = (p: Product | null) => !!p && p.flags.some((f) => f === "acid" || f === "benzoyl" || f === "retinoid");
  return strong(x) && strong(y);
};

function reasonsFor(p: Product, c: Ctx): string[] {
  const out: string[] = [];
  const hit = c.concerns.filter((k) => p.concerns.includes(k));
  const actives = p.ingredients.filter((i) => i.name !== "UV filters").map((i) => i.name.replace(/ \(.*\)/, "").toLowerCase().replace("vitamin c", "vitamin C"));
  if (hit.length) out.push(`You mentioned ${hit.map((k) => CONCERN_WORDS[k]).join(" and ")}. ${actives.length ? `This one has ${list(actives)}.` : "This formula is a good match."}`);
  if (c.a.skinType) out.push(`Suits ${c.a.skinType} skin.`);
  if (p.step === "sunscreen" && ["sometimes", "rare"].includes(c.a.spfOut ?? "")) out.push("You don't always wear sunscreen outside, so we looked for one that's easy to wear.");
  if (c.careful && p.concerns.includes("barrier")) out.push("Gentle enough for skin that needs extra care.");
  if (c.a.makeupOff && ["often", "sometimes", "rare", "never"].includes(c.a.makeupOff) && p.step === "cleanser") out.push("It also helps clear away what's left after you remove makeup.");
  return out;
}

// ── 3. Habits ──
function habitsFor(a: Answers, kid: boolean): Habit[] {
  const h: Habit[] = [];
  const add = (id: string, label: string, level: 1 | 2 | 3, seen: string, tryThis: string | null) => h.push({ id, label, level, seen, tryThis });

  const short = a.sleepHours === "hless" || a.sleepHours === "h6", late = a.sleepTime === "late" || a.sleepTime === "t12";
  if (kid) add("sleep", "Sleep", short || late ? 1 : a.sleepHours === "h7" ? 2 : 3,
    short || late ? "You go to bed quite late or sleep a short time." : "You're getting some good sleep.",
    short || late || a.sleepHours === "h7" ? "Growing bodies need 9 to 12 hours. Ask a grown-up to help you pick an earlier bedtime." : null);
  else add("sleep", "Sleep", a.sleepHours === "hless" || (short && late) ? 1 : short || late ? 2 : 3,
    `${labelFor("sleepHours", a.sleepHours!)} a night, asleep ${labelFor("sleepTime", a.sleepTime!).toLowerCase()}.`,
    short ? "Bring bedtime forward by 20 minutes this week, and keep going until you reach seven hours." : late ? "Try to be asleep closer to 11 pm. A steady time matters more than a perfect one." : null);

  add("water", "Water", a.water === "g5" ? 1 : a.water === "g6" ? 2 : 3,
    a.water === "g10" ? "Plenty of water. There's no need to push it higher." : `${labelFor("water", a.water!)} a day.`,
    a.water === "g5" ? (kid ? "Keep a fun bottle nearby and sip when you're thirsty." : "Keep a bottle in sight and drink when you're thirsty, more in hot weather. Water alone won't fix dry skin, so moisturiser still matters.") : null);

  const bad = [a.fastFood, a.sugar, a.spicy].filter((x) => x === "often").length;
  const few = a.meals === "m1";
  add("food", "Food", few || bad >= 2 || (a.nutritious === "no" && bad >= 1) ? 1 : a.meals === "m2" || bad === 1 || a.nutritious === "no" || a.protein === "no" ? 2 : 3,
    few ? "You're often getting by on one meal." : bad ? `${a.fastFood === "often" ? "Fried or fast food" : a.sugar === "often" ? "Sugary food" : "Very spicy food"} shows up often.` : "Your meals look fairly steady.",
    few ? (kid ? "Tell a grown-up if you often feel hungry or skip meals." : "Aim for regular meals through the day. If eating feels difficult, a doctor or someone you trust can help.")
      : bad ? (kid ? "Can you add one colourful fruit or vegetable today?" : "Keep the foods you love. Add a fruit, a vegetable or some dal, eggs, paneer or fish alongside them.")
      : a.protein === "no" ? "Add a source of protein to one meal a day." : a.nutritious === "no" ? "Add one fruit or vegetable to a meal you already eat." : null);

  add("movement", "Movement", a.exercise === "yes" ? 3 : 2, a.exercise === "yes" ? "You move every day." : "You don't move much every day.",
    a.exercise === "yes" ? null : kid ? "Dance to two songs today!" : "A 20-minute walk counts. Rinse your face once you've cooled down.");

  const out = a.spfOut;
  add("sun", "Sun care", out === "always" ? 3 : out === "often" ? 2 : 1,
    out === "always" ? "You're protected whenever you go out." : `Sunscreen outside: ${labelFor("spfOut", out!).toLowerCase()}.`,
    out === "always" ? null : kid ? "Ask a grown-up for sunscreen and a hat before you play outside." : "If you change only one thing, make it sunscreen every morning. Indoors, it matters most near bright windows.");

  const makeupLeft = ["sometimes", "rare", "never"].includes(a.makeupOff ?? "");
  const unclean = a.cleanTowel === "no" || a.touchFace === "yes" || a.bathing === "no";
  add("cleansing", "Clean habits", makeupLeft && unclean ? 1 : makeupLeft || unclean ? 2 : 3,
    makeupLeft ? "Makeup sometimes stays on overnight." : a.cleanTowel === "no" ? "Your face towel isn't always clean." : a.touchFace === "yes" ? "Your hands find your face a lot." : a.bathing === "no" ? "You don't bathe every day." : "Clean towel, hands off, all good.",
    makeupLeft ? "Keep your remover next to your toothbrush so the two happen together." : a.cleanTowel === "no" ? "Keep one small towel just for your face and wash it twice a week." : a.touchFace === "yes" ? "Wash your hands often, and keep them busy when you catch yourself." : a.bathing === "no" ? "A quick rinse after sweating is enough to help." : null);

  if (!kid) {
    const weak = [a.amCare, a.pmCare].filter((x) => x === "rare" || x === "never").length;
    add("consistency", "Consistency", weak === 2 ? 1 : weak === 1 || a.exfoliate === "everyday" ? 2 : 3,
      a.exfoliate === "everyday" ? "You exfoliate every day, which can wear skin down." : weak === 2 ? "Skincare isn't a habit yet." : weak === 1 ? `${a.amCare === "rare" || a.amCare === "never" ? "Mornings" : "Evenings"} tend to slip.` : "You show up for your skin.",
      a.exfoliate === "everyday" ? "Stop exfoliating for two weeks, then try once a week." : weak ? "Start with the shortest version. Three steps you do beat seven you don't." : null);
  }
  return h;
}

// ── 4. Put it together ──
export function recommend(a: Answers, products: Product[] = catalogue): Result {
  const age = AGE_FLOOR[a.age];
  const kid = age < 12;
  const habits = habitsFor(a, kid);
  if (kid) return kidResult(habits, products);

  const asked = (a.concerns ?? []).filter((c): c is Concern => c !== "none");
  const careful = (a.safety ?? []).some((s) => s === "sensitive" || s === "prescription") || a.exfoliate === "everyday";
  const c: Ctx = { a, age, concerns: asked, careful, has: (s) => (a.safety ?? []).some((x) => x === s) };
  const cap = CAP[a.budget ?? "any"];
  const owned = new Set<string>(a.owned ?? []);
  const weak = [a.amCare, a.pmCare].filter((x) => x === "rare" || x === "never").length;

  const ranked = products
    .filter((p) => p.kids !== "only" && isSafe(p, c) && (cap === null || p.price !== null))
    .map((p) => ({ p, s: score(p, c) })).sort((x, y) => y.s - x.s || x.p.id.localeCompare(y.p.id));
  const of = (step: Step) => ranked.filter((r) => r.p.step === step);
  const helpful = of("treatment").filter((r) => r.p.concerns.some((k) => asked.includes(k)));

  type Row = { p: Product; s: number } | null;
  const row = (step: Step): Row[] => (owned.has(step) || !of(step).length ? [null] : of(step));
  const treatments: Row[] = weak === 2 || !asked.length ? [null] : [null, ...helpful];
  const cost = (...r: Row[]) => r.reduce((t, x) => t + (x?.p.price ?? 0), 0);

  // Small enough (under 30k sets) to compare every possible combination exactly.
  let best: { set: Row[]; s: number } | null = null, cheapest: { set: Row[]; t: number } | null = null;
  for (const cl of row("cleanser")) for (const mo of row("moisturiser")) for (const su of row("sunscreen")) for (const tr of treatments) {
    if (clash(cl?.p ?? null, tr?.p ?? null)) continue;
    const set = [cl, tr, mo, su], t = cost(...set);
    if (!cheapest || t < cheapest.t) cheapest = { set, t };
    if (cap !== null && t > cap) continue;
    const s = set.reduce((n, x) => n + (x?.s ?? 0), 0);
    if (!best || s > best.s) best = { set, s };
  }
  const chosen = (best?.set ?? cheapest!.set).filter((x): x is NonNullable<Row> => x !== null).map((x) => x.p);
  const total = chosen.reduce((t, p) => t + (p.price ?? 0), 0);
  const left = cap === null ? null : cap - total;

  const get = (s: Step) => chosen.find((p) => p.step === s);
  const cleanser = get("cleanser"), treatment = get("treatment"), moisturiser = get("moisturiser"), sunscreen = get("sunscreen");

  const picks: Pick[] = chosen.map((product) => {
    const others = of(product.step).filter((r) => r.p.id !== product.id && r.p.price !== null
      && (product.step !== "treatment" || helpful.includes(r))
      && !clash(r.p, product.step === "cleanser" ? treatment ?? null : product.step === "treatment" ? cleanser ?? null : null));
    const here = product.price ?? 0;
    const saver = others.find((r) => r.p.price! < here);
    const upgrade = others.find((r) => r.p.price! > here && (left === null || r.p.price! - here <= left));
    return { product, reasons: reasonsFor(product, c), swaps: [
      ...(saver ? [{ product: saver.p, kind: "saver" as const, difference: here - saver.p.price! }] : []),
      ...(upgrade ? [{ product: upgrade.p, kind: "upgrade" as const, difference: upgrade.p.price! - here }] : []),
    ] };
  });

  // Extras are never added to the total.
  const optional: Result["optional"] = [];
  if (!treatment && asked.length) {
    const t = helpful.find((r) => !clash(r.p, cleanser ?? null));
    if (t) optional.push({ product: t.p, reason: weak === 2 ? "Once the three basics feel automatic, usually after a month, this is the next one to add." : "This didn't fit your budget. Add it later if you'd like to." });
  }
  if (weak === 0 && age >= 16) {
    const t = of("toner").find((r) => r.p.concerns.some((k) => asked.includes(k)) && !clash(r.p, cleanser ?? null) && !clash(r.p, treatment ?? null)) ?? null;
    if (t) optional.push({ product: t.p, reason: "You already keep a routine, so you may enjoy a toner. Your skin will be fine without it." });
  }

  // Routine
  const strongWash = !!cleanser?.flags.some((f) => f === "acid" || f === "benzoyl");
  const own = (what: string) => `Use the ${what} you already have and like.`;
  const step = (s: Step, title: string, p: Product | undefined, mine: string): RoutineStep[] =>
    p ? [{ step: s, title, pick: p, note: p.howTo }] : owned.has(s) ? [{ step: s, title, note: own(mine) }] : [];
  const treatSlot: Slot = treatment?.slots.includes("pm") ? "pm" : "am";
  const serum = (slot: Slot): RoutineStep[] => treatment && treatSlot === slot ? [{ step: "treatment", title: "Treat", pick: treatment, note: treatment.howTo }] : [];
  const routine: Result["routine"] = {
    am: [
      ...(strongWash ? [{ step: "rinse" as const, title: "Rinse", note: "Just lukewarm water. Your evening wash does the hard work." }] : step("cleanser", "Cleanse", cleanser, "face wash")),
      ...serum("am"),
      ...step("moisturiser", "Moisturise", moisturiser, "moisturiser"),
      ...step("sunscreen", "Protect", sunscreen, "sunscreen"),
    ],
    pm: [
      ...(a.makeupOff && a.makeupOff !== "nowear" ? [{ step: "rinse" as const, title: "Take off makeup", note: "On makeup days, remove it first. A clean cotton pad and any gentle remover will do." }] : []),
      ...step("cleanser", "Cleanse", cleanser, "face wash"),
      ...serum("pm"),
      ...step("moisturiser", "Moisturise", moisturiser, "moisturiser"),
    ],
  };

  // Precautions
  const pre = ["Patch test anything new behind your ear or on your inner arm for 24 hours. Add one product at a time, a week apart."];
  const flags = new Set(chosen.concat(optional.map((o) => o.product)).flatMap((p) => p.flags));
  if (c.has("pregnant")) pre.push("We left out retinal, salicylic acid, benzoyl peroxide and tranexamic acid. Please show this list to your doctor before you start.");
  if (c.has("private")) pre.push("You preferred not to say, so we left out the stronger ingredients.");
  if (c.has("prescription")) pre.push("Check with whoever prescribed your treatment before adding a new product.");
  if (c.has("sensitive")) pre.push("With eczema, rosacea or very reactive skin, a dermatologist should have the final word.");
  if (c.has("fragrance")) pre.push("We removed products we know contain fragrance. Formulas change, so read the label as well.");
  if (flags.has("retinoid")) pre.push("Retinal can make skin sun-sensitive. Use it in the evening only, wear sunscreen daily, and stop if you become pregnant.");
  if (flags.has("acid") || flags.has("benzoyl")) pre.push("Acids and benzoyl peroxide can be drying. If your skin stings or peels, stop until it settles.");
  if (a.shave && a.shave !== "never") pre.push("Clean and disinfect your razor every time." + (treatment || strongWash ? " Use only a gentle wash and moisturiser on the evening you shave." : ""));
  if (asked.includes("acne")) pre.push("Painful, deep or scarring acne needs a dermatologist. Products alone may not be enough.");
  if (asked.includes("spots")) pre.push("Dark spots take 8 to 12 weeks to fade and return without sunscreen. See a doctor about any mark that changes shape or colour.");
  if (age < 16) pre.push("Share this with a parent or guardian before buying anything. At your age, simple is best.");

  const niceToHave = [
    a.silkPillow === "no" && "A silk or satin pillowcase feels smoother on skin and hair. A clean cotton one, changed weekly, does most of the job.",
    a.silkBonnet === "no" && a.silkPillow === "no" && "Tie hair back at night to keep its oils off your face. A bonnet is one way to do it.",
    a.woodenComb === "no" && "A wooden comb can be gentler on hair. It won't change your skin.",
    a.supplements === "yes" && "Tell your doctor which supplements you take, especially with other medicines.",
    a.weeklyCare === "no" && "A weekly mask is a pleasure, not a requirement.",
  ].filter((x): x is string => !!x);

  const needHabits = habits.filter((h) => h.level === 1).length > 0 || habits.filter((h) => h.level === 2).length >= 3;
  const kind = needHabits && chosen.length ? "both" : needHabits ? "lifestyle" : chosen.length ? "routine" : "none";
  const verdict = {
    both: { title: "A bit of both", text: "Your habits and your products can help each other. Start with one habit and the basic steps." },
    lifestyle: { title: "Habits first", text: "You already have what you need on the shelf. The biggest change will come from your day, not a new bottle." },
    routine: { title: "Your habits are doing their part", text: "A simple, steady routine is the missing piece." },
    none: { title: "You don't need to buy anything", text: "Keep using what you have. Come back if your skin changes." },
  }[kind];

  const glossary = new Map<string, { name: string; does: string; foundIn: string[] }>();
  for (const p of chosen) for (const i of p.ingredients) {
    const g = glossary.get(i.name) ?? { ...i, foundIn: [] };
    g.foundIn.push(`${p.brand} ${p.name}`); glossary.set(i.name, g);
  }

  return {
    kid, habits, niceToHave, picks, optional, routine, precautions: pre,
    headline: asked.length ? `${cap1(a.skinType!)} skin, with ${list(asked.map((k) => CONCERN_WORDS[k]))} on its mind.` : `${cap1(a.skinType!)} skin, nothing to fix.`,
    summary: weak === 2 ? "We kept this to the basics so it's easy to start." : treatment ? "Three basics, plus one step aimed at what you told us." : "Just the basics. They do most of the work.",
    skin: { type: a.skinType ?? null, concerns: asked.map((k) => labelFor("concerns", k)) },
    verdict: { kind, ...verdict },
    budget: { cap, total, left, over: cap !== null && total > cap, hasEstimates: chosen.some((p) => p.priceBasis !== "listed") },
    ingredients: [...glossary.values()],
  };
}

const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1);
const list = (x: string[]) => (x.length < 2 ? x.join("") : `${x.slice(0, -1).join(", ")} and ${x.at(-1)}`);

/**
 * Kids' picks, in the order we prefer them. The first one with a price leads; the rest become
 * cheaper or pricier swaps. Everything here is mild, and the sunscreens are mineral-only.
 */
const KID_PICKS: Record<"cleanser" | "moisturiser" | "sunscreen", string[]> = {
  cleanser: ["cetaphil-gentle", "sebamed-baby-wash", "johnsons-top-to-toe"],
  moisturiser: ["cetaphil-baby-lotion", "sebamed-baby-cream", "cerave-moist-lotion", "johnsons-baby-lotion"],
  sunscreen: ["mothersparsh-kids", "skininspired-kidscreen", "sunscoop-kids"],
};

/** 5 to 11: habits first, plus three gentle basics a grown-up picks up. No actives, ever. */
function kidResult(habits: Habit[], products: Product[]): Result {
  const s = (title: string, note: string, pick?: Product, step: RoutineStep["step"] = "rinse"): RoutineStep => ({ step, title, note, pick });
  const why: Record<string, string> = {
    cleanser: "Mild and soap-free, so it cleans without drying.",
    moisturiser: "Keeps cheeks soft after washing and after time in the sun or the pool.",
    sunscreen: "Mineral-only, which is the gentlest kind for children.",
  };
  const picks: Pick[] = (Object.keys(KID_PICKS) as (keyof typeof KID_PICKS)[]).flatMap((step) => {
    const list = KID_PICKS[step].map((id) => products.find((p) => p.id === id && p.kids && p.price !== null)).filter((p): p is Product => !!p);
    const [lead, ...rest] = list;
    if (!lead) return [];
    const here = lead.price!;
    const saver = rest.filter((p) => p.price! < here).sort((a, b) => a.price! - b.price!)[0];
    const upgrade = rest.find((p) => p.price! > here);
    return [{ product: lead, reasons: [why[step]], swaps: [
      ...(saver ? [{ product: saver, kind: "saver" as const, difference: here - saver.price! }] : []),
      ...(upgrade ? [{ product: upgrade, kind: "upgrade" as const, difference: upgrade.price! - here }] : []),
    ] }];
  });
  const get = (st: Step) => picks.find((p) => p.product.step === st)?.product;
  const wash = get("cleanser"), cream = get("moisturiser"), sun = get("sunscreen");
  const chosen = picks.map((p) => p.product);
  const total = chosen.reduce((t, p) => t + p.price!, 0);
  const glossary = new Map<string, { name: string; does: string; foundIn: string[] }>();
  for (const p of chosen) for (const i of p.ingredients) {
    const g = glossary.get(i.name) ?? { ...i, foundIn: [] };
    g.foundIn.push(`${p.brand} ${p.name}`); glossary.set(i.name, g);
  }
  return {
    kid: true, habits, niceToHave: [], picks, optional: [], ingredients: [...glossary.values()],
    headline: "Your skin is already doing a great job!",
    summary: "Good habits do most of the work. Three gentle basics help with the rest.",
    skin: { type: null, concerns: [] },
    verdict: { kind: "both", title: "Three gentle basics", text: "Wash, moisturise and sunscreen, picked out with a grown-up. Plus water, sleep, play and a hat in the sun." },
    routine: {
      am: [s("Splash", "Wash your face with lukewarm water and pat it dry with a clean towel."), s("Soft cheeks", cream?.howTo ?? "", cream, "moisturiser"), s("Sun shield", (sun?.howTo ?? "") + " A hat and shade help too.", sun, "sunscreen")],
      pm: [s("Wash the day away", wash?.howTo ?? "Use a mild wash your grown-up picks.", wash, "cleanser"), s("Soft cheeks", "A little lotion if your skin feels dry or tight.", cream, "moisturiser"), s("Sleep tight", "Snuggle up and get 9 to 12 hours.")],
    },
    budget: { cap: null, total, left: null, over: false, hasEstimates: chosen.some((p) => p.priceBasis !== "listed") },
    precautions: [
      "Grown-ups: try each product on a small patch of the inner arm for a day before using it on the face.",
      "Grown-ups: sunscreen works best with shade, a hat and covered arms. Skip the midday sun when you can.",
      "Grown-ups: Johnson's products contain fragrance. Choose an unscented one if your child's skin is sensitive.",
      "Grown-ups: children don't need acne, anti-ageing or brightening products. If your child's skin is itchy, sore or has a rash that won't go away, see a paediatrician.",
    ],
  };
}
