import { z } from "zod";

/** Every answer the questionnaire can produce. Shared by the browser and the API. */
const often = z.enum(["often", "sometimes", "rare", "never"]);
const spf = z.enum(["always", "often", "sometimes", "rare"]);
const yn = z.enum(["yes", "no"]);
const rhythm = z.enum(["everyday", "weekly", "monthly", "never"]);

export const answersSchema = z.object({
  age: z.enum(["a5", "a12", "a16", "a20", "a31", "a51"]),
  look: z.enum(["soft", "structured", "neutral"]).default("neutral"),
  skinType: z.enum(["dry", "oily", "combination", "normal"]),
  concerns: z.array(z.enum(["acne", "spots", "dullness", "dehydration", "pores", "lines", "barrier", "none"])).max(3),
  safety: z.array(z.enum(["pregnant", "prescription", "sensitive", "fragrance", "private", "none"])),
  owned: z.array(z.enum(["cleanser", "moisturiser", "sunscreen", "none"])),
  budget: z.enum(["b1000", "b2000", "b4000", "any"]),
  sleepHours: z.enum(["h8", "h7", "h6", "hless"]),
  sleepTime: z.enum(["t10", "t11", "t12", "late"]),
  water: z.enum(["g10", "g8", "g6", "g5"]),
  exercise: yn, bathing: yn,
  meals: z.enum(["m3", "m2", "m1"]),
  mealTimes: z.array(z.enum(["breakfast", "lunch", "snacks", "dinner", "none"])),
  makeupOff: z.enum(["often", "sometimes", "rare", "never", "nowear"]),
  spfOut: spf, spfIn: spf,
  fastFood: often, sugar: often, spicy: often, amCare: often, pmCare: often,
  woodenComb: yn, silkPillow: yn, cleanTowel: yn, touchFace: yn, silkBonnet: yn,
  supplements: yn, protein: yn, nutritious: yn,
  shave: rhythm, exfoliate: rhythm, weeklyCare: yn,
}).partial().required({ age: true });

export type Answers = z.infer<typeof answersSchema>;
export type Draft = Partial<Answers>;
export type QId = keyof Answers;

export interface Option { value: string; label: string; note?: string; when?: (a: Draft) => boolean }
export interface Question {
  id: QId;
  text: string;
  kidText?: string;
  help?: string;
  kind: "single" | "multi";
  max?: number;
  options: Option[];
  when?: (a: Draft) => boolean;
  /** Extra line that appears once a matching answer is chosen. */
  tip?: (a: Draft) => string | null;
}
export interface Screen { id: string; section: Section; title: string; kidTitle?: string; intro?: string; questions: Question[] }
export type Section = "You" | "Skin" | "Budget" | "Rest" | "Food" | "Sun and care" | "Grooming";

const FREQ: Option[] = [
  { value: "often", label: "Often" }, { value: "sometimes", label: "Sometimes" },
  { value: "rare", label: "Rarely" }, { value: "never", label: "Never" },
];
const SPF: Option[] = [
  { value: "always", label: "Always" }, { value: "often", label: "Often" },
  { value: "sometimes", label: "Sometimes" }, { value: "rare", label: "Rarely" },
];
const YN: Option[] = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];
const RHYTHM: Option[] = [
  { value: "everyday", label: "Every day" }, { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" }, { value: "never", label: "Never" },
];

const notKid = (a: Draft) => a.age !== "a5";
const sixteenUp = (a: Draft) => notKid(a) && a.age !== "a12";

export const screens: Screen[] = [
  {
    id: "you", section: "You", title: "First, make this yours", questions: [
      { id: "age", text: "How old are you?", kind: "single", options: [
        { value: "a5", label: "5 to 11" }, { value: "a12", label: "12 to 15" }, { value: "a16", label: "16 to 19" },
        { value: "a20", label: "20 to 30" }, { value: "a31", label: "31 to 50" }, { value: "a51", label: "Over 50" } ] },
      { id: "look", text: "Pick a look (optional)", help: "This only changes how the site looks. It never changes your products.", kind: "single", options: [
        { value: "neutral", label: "Signature", note: "The core palette" },
        { value: "soft", label: "Feminine", note: "Softer, floral" },
        { value: "structured", label: "Masculine", note: "Pared back, structured" } ] },
    ],
  },
  {
    id: "skin", section: "Skin", title: "What does your skin do by midday?", intro: "Not sure? Wash your face, put nothing on it, and look again after an hour.",
    questions: [{ id: "skinType", text: "Your skin type", kind: "single", when: notKid, options: [
      { value: "dry", label: "Dry", note: "Feels tight, rough or flaky" },
      { value: "oily", label: "Oily", note: "Shiny all over" },
      { value: "combination", label: "Combination", note: "Shiny forehead and nose, drier cheeks" },
      { value: "normal", label: "Normal", note: "Comfortable, neither shiny nor tight" } ] }],
  },
  {
    id: "concerns", section: "Skin", title: "What would you like to work on?", intro: "Choose up to three.",
    questions: [{ id: "concerns", text: "Your main concerns", kind: "multi", max: 3, when: notKid, options: [
      { value: "acne", label: "Acne and pimples" }, { value: "spots", label: "Dark spots or melasma" },
      { value: "dullness", label: "Dullness" }, { value: "dehydration", label: "Dehydration" },
      { value: "pores", label: "Visible pores" }, { value: "lines", label: "Fine lines", when: (a) => a.age !== "a12" && a.age !== "a16" },
      { value: "barrier", label: "Redness or irritation" }, { value: "none", label: "Nothing in particular" } ] }],
  },
  {
    id: "safety", section: "Skin", title: "Anything we should be careful about?", intro: "This removes ingredients that may not suit you.",
    questions: [{ id: "safety", text: "Choose all that apply", kind: "multi", when: notKid, options: [
      { value: "pregnant", label: "Pregnant, trying or breastfeeding", when: (a) => a.age !== "a12" && a.age !== "a51" },
      { value: "prescription", label: "Using a prescription skin treatment" },
      { value: "sensitive", label: "Eczema, rosacea or very reactive skin" },
      { value: "fragrance", label: "Fragrance bothers my skin" },
      { value: "private", label: "Prefer not to say", note: "We'll play it safe" },
      { value: "none", label: "None of these" } ] }],
  },
  {
    id: "budget", section: "Budget", title: "What feels comfortable to spend?", intro: "This is for your whole starting routine, not each product. You can change it later.",
    questions: [
      { id: "budget", text: "Your budget", kind: "single", when: notKid, options: [
        { value: "b1000", label: "Up to ₹1,000" }, { value: "b2000", label: "Up to ₹2,000" },
        { value: "b4000", label: "Up to ₹4,000" }, { value: "any", label: "No fixed limit" } ] },
      { id: "owned", text: "Do you already have one you like?", help: "We won't ask you to buy it again.", kind: "multi", when: notKid, options: [
        { value: "cleanser", label: "Face wash" }, { value: "moisturiser", label: "Moisturiser" },
        { value: "sunscreen", label: "Sunscreen" }, { value: "none", label: "Not yet" } ] },
    ],
  },
  {
    id: "sleep", section: "Rest", title: "How are your nights?", kidTitle: "Time for bed!", intro: "Falling asleep somewhere between 9 and 11 pm suits most people.",
    questions: [
      { id: "sleepHours", text: "How long do you usually sleep?", kind: "single", options: [
        { value: "h8", label: "8 hours or more" }, { value: "h7", label: "7 to 8 hours" },
        { value: "h6", label: "About 6 hours" }, { value: "hless", label: "Less than 6 hours" } ] },
      { id: "sleepTime", text: "When do you fall asleep?", kind: "single", options: [
        { value: "t10", label: "By 10 pm" }, { value: "t11", label: "By 11 pm" },
        { value: "t12", label: "Around midnight" }, { value: "late", label: "After midnight" } ] },
    ],
  },
  {
    id: "move", section: "Rest", title: "Water and movement", kidTitle: "Splash and play",
    questions: [
      { id: "water", text: "How much do you drink in a day?", help: "Count glasses of about 250 ml.", kind: "single", options: [
        { value: "g10", label: "10 glasses" }, { value: "g8", label: "8 glasses" },
        { value: "g6", label: "6 glasses" }, { value: "g5", label: "5 or fewer" } ] },
      { id: "exercise", text: "Do you exercise every day?", kidText: "Do you run around and play every day?", kind: "single", options: YN },
      { id: "bathing", text: "Do you bathe every day?", kidText: "Do you have a bath every day?", kind: "single", options: YN },
    ],
  },
  {
    id: "meals", section: "Food", title: "When do you eat?", kidTitle: "Yum! When do you eat?",
    questions: [
      { id: "meals", text: "How many meals do you have most days?", kind: "single", options: [
        { value: "m3", label: "3 meals" }, { value: "m2", label: "2 meals" }, { value: "m1", label: "1 or fewer" } ] },
      { id: "mealTimes", text: "Which of these times do you usually eat at?", help: "Choose all that fit.", kind: "multi", options: [
        { value: "breakfast", label: "Breakfast", note: "8 to 10 am" }, { value: "lunch", label: "Lunch", note: "12 to 2 pm" },
        { value: "snacks", label: "Snacks", note: "5 to 6 pm" }, { value: "dinner", label: "Dinner", note: "7:30 to 9:30 pm" },
        { value: "none", label: "My times change" } ] },
    ],
  },
  {
    id: "cravings", section: "Food", title: "And what's on the plate?", kidTitle: "What's on your plate?",
    questions: [
      { id: "fastFood", text: "Fast, fried or street food", kind: "single", options: FREQ },
      { id: "sugar", text: "Sugary food and drinks", kind: "single", options: FREQ },
      { id: "spicy", text: "Very spicy food", kind: "single", when: notKid, options: FREQ },
      { id: "nutritious", text: "Do you mostly eat nutritious food?", kidText: "Do you eat fruit and vegetables most days?", kind: "single", options: YN },
      { id: "protein", text: "Do you have protein every day?", kind: "single", when: notKid, options: YN },
      { id: "supplements", text: "Do you take health supplements?", kind: "single", when: notKid, options: YN },
    ],
  },
  {
    id: "sun", section: "Sun and care", title: "You and the sun", kidTitle: "Hello, sunshine!",
    questions: [
      { id: "spfOut", text: "Sunscreen when you step outside", kidText: "Does a grown-up put sunscreen on you before you go out?", kind: "single", options: SPF },
      { id: "spfIn", text: "Sunscreen at home", kind: "single", when: notKid, options: SPF },
    ],
  },
  {
    id: "routine", section: "Sun and care", title: "Your routine right now", intro: "There's no right answer. We match the routine to what you'll keep up.",
    questions: [
      { id: "amCare", text: "Morning skincare", kind: "single", when: notKid, options: FREQ },
      { id: "pmCare", text: "Evening skincare", kind: "single", when: notKid, options: FREQ },
      { id: "makeupOff", text: "Taking makeup off before bed", kind: "single", when: notKid, options: [...FREQ, { value: "nowear", label: "I don't wear makeup" }] },
    ],
  },
  {
    id: "touch", section: "Grooming", title: "The little things", kidTitle: "Clean hands club",
    questions: [
      { id: "cleanTowel", text: "Do you dry your face with a clean towel?", kind: "single", options: YN },
      { id: "touchFace", text: "Do you touch your face a lot?", kind: "single", options: YN },
      { id: "silkPillow", text: "Do you sleep on a silk pillowcase?", kind: "single", when: notKid, options: YN },
      { id: "silkBonnet", text: "Do you wear a silk hair bonnet?", kind: "single", when: notKid, options: YN },
      { id: "woodenComb", text: "Do you use a wooden brush or comb?", kind: "single", when: notKid, options: YN },
    ],
  },
  {
    id: "groom", section: "Grooming", title: "Last few", questions: [
      { id: "shave", text: "How often do you shave your face?", kind: "single", when: sixteenUp, options: RHYTHM,
        tip: (a) => a.shave && a.shave !== "never" ? "Clean and disinfect the razor, and use it properly every time." : null },
      { id: "exfoliate", text: "How often do you exfoliate your face?", kind: "single", when: notKid, options: RHYTHM,
        tip: (a) => a.exfoliate === "everyday" ? "Every day is more than most skin can handle. We'll plan around that." : null },
      { id: "weeklyCare", text: "Do you do a weekly facial or mask?", kind: "single", when: notKid, options: YN },
    ],
  },
];

export const visibleQuestions = (s: Screen, a: Draft) => s.questions.filter((q) => !q.when || q.when(a));
export const visibleScreens = (a: Draft) => screens.filter((s) => visibleQuestions(s, a).length > 0);

export const visibleOptions = (q: Question, a: Draft) => q.options.filter((o) => !o.when || o.when(a));

/** Drop answers to questions or options this person can no longer see (e.g. after changing age). */
export function tidy(a: Draft): Draft {
  const out: Record<string, unknown> = { age: a.age, look: a.look ?? "neutral" };
  for (const s of visibleScreens(a)) for (const q of visibleQuestions(s, a)) {
    const ok = new Set(visibleOptions(q, a).map((o) => o.value));
    const v = a[q.id];
    if (Array.isArray(v)) { const kept = v.filter((x) => ok.has(x)); if (kept.length) out[q.id] = kept; }
    else if (v !== undefined && ok.has(v)) out[q.id] = v;
  }
  return out as Draft;
}

export function isAnswered(q: Question, a: Draft) {
  if (q.id === "look") return true; // optional by design
  const v = a[q.id];
  return Array.isArray(v) ? v.length > 0 : v !== undefined;
}
/** Ids of questions this person should have answered but hasn't. */
export const missingAnswers = (a: Draft) =>
  visibleScreens(a).flatMap((s) => visibleQuestions(s, a)).filter((q) => !isAnswered(q, a)).map((q) => q.id);

export const labelFor = (id: QId, value: string) =>
  screens.flatMap((s) => s.questions).find((q) => q.id === id)?.options.find((o) => o.value === value)?.label ?? value;
