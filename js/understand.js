// Free, on-device "Describe yourself": turns a student's own words (English, Hinglish, Hindi, Punjabi)
// into the same profile the quiz builds. No API, no cost, nothing leaves the phone.
//
// Two signals are combined:
//   1. Keywords: a small hand-written dictionary per RIASEC interest, in four languages, with negation
//      ("biology pasand NAHI hai" counts against). Always available, instant.
//   2. Meaning: sentence embeddings from a small open model running in the browser (see local-ai.js).
//      Each clause the student wrote is compared with example sentences for each interest
//      (cosine similarity). This catches things no dictionary lists ("I keep taking apart old radios").
// Everything else (stream, budget, exams, job type, location, years) is read with simple rules,
// and every field we fill is listed back to the student so they can see what was understood.
import { RIASEC } from "./data.js";

// Example sentences per interest, used for the embedding (meaning) comparison.
export const DESCRIPTORS = {
  R: ["I like fixing machines and repairing bikes or engines", "I enjoy building things with my hands and using tools", "I love sports, outdoor work, farming or the army"],
  I: ["I love science, maths and solving puzzles", "I enjoy experiments, research and understanding how things work", "I like coding, computers and logical problems"],
  A: ["I love drawing, painting and design", "I enjoy writing stories, music, dance or acting", "I like making videos, photography and fashion"],
  S: ["I like helping people and caring for others", "I enjoy teaching and explaining things to friends", "I want to care for patients or animals"],
  E: ["I want to lead a team and manage people", "I want to start my own business and sell things", "I like convincing people, politics and making deals"],
  C: ["I like organising records, accounts and numbers", "I enjoy work with clear rules where accuracy matters", "I like banking, data entry and office work"],
};

// Keyword dictionary (lower-case). Latin words match whole words; Devanagari/Gurmukhi match as substrings.
const KEYWORDS = {
  R: ["fix", "fixing", "repair", "repairing", "machine", "machines", "engine", "engines", "bike", "bikes", "car", "cars", "tools", "build", "building", "banana", "jodna", "thik", "theek", "outdoor", "outdoors", "sports", "sport", "farming", "farm", "kheti", "electric", "wiring", "mechanic", "army", "fauj", "defence", "pilot", "plane", "planes", "ship", "gym", "मशीन", "खेती", "खेल", "फौज", "ਮਸ਼ੀਨ", "ਖੇਤੀ", "ਖੇਡ", "ਫੌਜ"],
  I: ["science", "physics", "chemistry", "maths", "math", "mathematics", "puzzle", "puzzles", "research", "experiment", "experiments", "coding", "code", "computer", "computers", "programming", "biology", "bio", "scientist", "logic", "ganit", "vigyan", "padhai", "sochna", "sawal", "space", "technology", "tech", "विज्ञान", "गणित", "कंप्यूटर", "ਵਿਗਿਆਨ", "ਗਣਿਤ", "ਕੰਪਿਊਟਰ"],
  A: ["draw", "drawing", "paint", "painting", "art", "arts", "design", "designing", "writing", "write", "story", "stories", "music", "singing", "sing", "dance", "dancing", "acting", "video", "videos", "youtube", "photography", "photos", "fashion", "creative", "sketch", "sketching", "editing", "drawing", "likhna", "gaana", "naachna", "nachna", "reels", "instagram", "कला", "गाना", "चित्र", "डिज़ाइन", "ਕਲਾ", "ਗਾਉਣਾ", "ਗੀਤ", "ਡਿਜ਼ਾਈਨ"],
  S: ["help", "helping", "teach", "teaching", "care", "caring", "patients", "people", "logon", "logo", "seva", "nurse", "animals", "animal", "janwar", "counselling", "social", "children", "kids", "society", "padhana", "padhane", "padhaana", "padhau", "bacche", "bacchon", "bachon", "bachhon", "sikhana", "sikhane", "madad", "ilaaj", "doctor", "dekhbhal", "मदद", "सेवा", "पढ़ाना", "लोगों", "ਮਦਦ", "ਸੇਵਾ", "ਪੜ੍ਹਾਉਣਾ", "ਲੋਕਾਂ"],
  E: ["lead", "leader", "leading", "business", "dhanda", "vyapar", "sell", "selling", "sales", "startup", "company", "manage", "management", "politics", "persuade", "convince", "entrepreneur", "boss", "marketing", "brand", "shop", "dukaan", "dukan", "व्यापार", "बिज़नेस", "बिजनेस", "ਕਾਰੋਬਾਰ", "ਬਿਜ਼ਨਸ"],
  C: ["accounts", "accounting", "numbers", "records", "data", "banking", "bank", "organise", "organize", "organising", "rules", "accurate", "accuracy", "office", "files", "excel", "hisab", "hisaab", "tax", "हिसाब", "बैंक", "ਹਿਸਾਬ", "ਬੈਂਕ"],
};
const NEGATIONS = ["not", "no", "don't", "dont", "never", "hate", "nahi", "nahin", "nai", "na", "mat", "boring", "bore", "dislike", "नहीं", "ਨਹੀਂ", "ਨਹੀ"];
const FEARS = ["darr", "dar", "darta", "darti", "scared", "afraid", "fear", "tension", "stress", "mushkil", "tough", "hard", "avoid", "डर", "ਡਰ"];
const EXAM_WORDS = ["neet", "jee", "upsc", "exam", "exams", "entrance", "competitive", "pariksha", "cat", "clat", "nda", "परीक्षा", "ਪ੍ਰੀਖਿਆ", "ਇਮਤਿਹਾਨ"];

const NAMES = { R: "hands-on work", I: "figuring things out", A: "creating things", S: "helping people", E: "leading and persuading", C: "order and accuracy" };

// Split into clauses at punctuation and at "but"-type words, so negation stays local:
// "I love drawing but maths is boring" → ["i love drawing", "maths is boring"].
export function clauses(text) {
  return text.toLowerCase()
    .split(/[.,;!?\n।|]+|\s(?:but|par|lekin|magar|however|though|and|aur|te|ate)\s|\s(?:पर|लेकिन|मगर|और|ਪਰ|ਅਤੇ|ਤੇ)\s/u)
    .map((c) => c.trim()).filter(Boolean);
}

const words = (c) => c.split(/[^\p{L}\p{M}'+]+/u).filter(Boolean);
const has = (c, list) => {
  const ws = new Set(words(c));
  return list.filter((k) => (/[a-z]/.test(k) ? ws.has(k) : c.includes(k)));
};

// Keyword signal per interest: +1 for each liked word, -1 for each word in a negated clause.
export function keywordSignal(text) {
  const out = Object.fromEntries(RIASEC.map((t) => [t, 0]));
  for (const c of clauses(text)) {
    const negative = has(c, NEGATIONS).length > 0 || (has(c, FEARS).length > 0 && has(c, EXAM_WORDS).length === 0);
    for (const t of RIASEC) out[t] += has(c, KEYWORDS[t]).length * (negative ? -1 : 1);
  }
  return out;
}

// Clauses about the student's situation rather than their likes ("I'm a commerce student", "budget 5 lakh").
const SITUATION = /\b(pcm|pcb|pcmb|commerce|arts|humanities|medical|non[\s-]?medical|stream|class|student|budget|lakh|lac|exam|neet|jee|upsc|government|govt|sarkari|private|abroad|canada)\b|ਸਟ੍ਰੀਮ|ਬਜਟ|ਲੱਖ|ਮੈਡੀਕਲ|ਸਰਕਾਰੀ|लाख|सरकारी|मेडिकल/;

// The embedding model only understands English, so Hinglish/Hindi/Punjabi clauses are left to the keywords.
const NOT_ENGLISH = /[^\u0000-\u024f\s'’]|\b(mujhe|mujhko|mera|meri|mere|hai|hain|hoon|hu|ka|ki|ke|ko|mein|lagta|lagti|accha|achha|karna|karta|karti|pasand|nahi|bahut|aur|main|ae|nu|vich|menu|mainu)\b/;

// Clauses that say something positive about what the student likes (used for the meaning comparison;
// negated clauses are left to the keywords, and situation clauses are skipped).
export function positiveClauses(text) {
  return clauses(text).filter((c) => !has(c, NEGATIONS).length && !has(c, FEARS).length && !SITUATION.test(c) && !NOT_ENGLISH.test(c) && words(c).length >= 2);
}

// Combine both signals into 0–1 interest scores.
// semantic: for each interest, the best cosine similarity between any clause and that interest's examples
// (or null when the model isn't available). Similarities are standardised across the 6 interests, because
// only "which interests stand out" matters, not the raw cosine level.
export function interestScores(kw, semantic = null) {
  const scores = {};
  let z = null;
  if (semantic) {
    const vals = RIASEC.map((t) => semantic[t]);
    const mean = vals.reduce((s, x) => s + x, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((s, x) => s + (x - mean) ** 2, 0) / vals.length) || 1;
    z = Object.fromEntries(RIASEC.map((t) => [t, (semantic[t] - mean) / sd]));
  }
  for (const t of RIASEC) {
    let s = 0.5 + 0.22 * Math.tanh(kw[t]) + (kw[t] > 1 ? 0.08 : 0) - (kw[t] < 0 ? 0.12 : 0);
    if (z) s += 0.12 * Math.max(-1.5, Math.min(1.5, z[t]));
    scores[t] = Math.min(1, Math.max(0, s));
  }
  return scores;
}

// Stream, stage, budget, exams, job type, location, years: simple rules, only filled when clearly stated.
export function readSlots(text) {
  const t = ` ${text.toLowerCase()} `;
  const slots = {};
  if (/pcmb/.test(t)) slots.stream = "PCMB";
  else if (/\bpcm\b|non[\s-]?medical|ਨਾਨ[\s-]?ਮੈਡੀਕਲ|नॉन[\s-]?मेडिकल/.test(t)) slots.stream = "PCM";
  else if (/\bpcb\b|\bmedical\b|ਮੈਡੀਕਲ|मेडिकल/.test(t)) slots.stream = "PCB";
  else if (/\bcommerce\b|\bcomm\b|ਕਾਮਰਸ|कॉमर्स/.test(t)) slots.stream = "COM";
  else if (/\barts\b|humanities|ਆਰਟਸ|आर्ट्स/.test(t)) slots.stream = "ARTS";

  if (/(passed|pass|finished|completed|done|kar li|kar liya|ho gayi|ho gaya)\D{0,12}(12|12th|twelfth|\+2)|(12|12th|\+2)\D{0,6}(pass|passed|done|complete|ho gayi|kar li)/.test(t)) slots.stage = "12";
  else if (/\b(11|12|11th|12th)\b|\+2|plus two|class 1[12]|ਬਾਰ੍ਹਵੀਂ|ਗਿਆਰ੍ਹਵੀਂ|बारहवीं|ग्यारहवीं/.test(t)) slots.stage = "11";
  else if (/\b10th\b|class 10|\b10 ?vi\b|matric|dasvi|dasvin|ਦਸਵੀਂ|दसवीं/.test(t)) slots.stage = "10";
  if (slots.stream && !slots.stage) slots.stage = "11";

  const money = t.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l\b|ਲੱਖ|लाख)/);
  if (money) { const n = Number(money[1]); slots.budget = n <= 2 ? "low" : n <= 5 ? "mid" : n <= 15 ? "high" : "any"; }
  else if (/\bloan\b|money is not a problem|paisa koi problem nahi|ਲੋਨ|लोन/.test(t)) slots.budget = "any";
  else if (/low budget|kam budget|paise? (kam|nahi)|garib|poor family|can't afford|cannot afford|ਪੈਸੇ ਘੱਟ|पैसे कम/.test(t)) slots.budget = "low";

  for (const c of clauses(text)) {
    if (!has(c, EXAM_WORDS).length) continue;
    if (has(c, FEARS).length || has(c, NEGATIONS).length) slots.exams = "avoid";
    else if (/crack|ready|prepare|preparing|bring it|confident|tayari|taiyari/.test(c)) slots.exams = "yes";
  }
  for (const c of clauses(text)) {
    if (!/sarkari|government|govt|ਸਰਕਾਰੀ|सरकारी|\bprivate\b/.test(c)) continue;
    const neg = has(c, NEGATIONS).length > 0;
    if (/\bprivate\b/.test(c)) slots.govt = neg ? "yes" : "private";
    else slots.govt = neg ? "private" : "yes";
  }
  if (/abroad|videsh|foreign|canada|australia|\busa\b|\buk\b|america|germany|ਵਿਦੇਸ਼|ਕੈਨੇਡਾ|विदेश/.test(t)) slots.location = "abroad";
  else if (/punjab|ghar ke paas|near (my )?home|near family|apne (state|sheher|shehar)|ਪੰਜਾਬ|पंजाब/.test(t)) slots.location = "punjab";
  if (/jaldi|quick(ly)?|soon|short course|early job|earn (soon|early|quickly)|ਜਲਦੀ|जल्दी/.test(t)) slots.years = "short";
  return slots;
}

// The whole thing: text (+ optional per-interest similarities from the model) → quiz-style profile.
export function understand(text, semantic = null) {
  const kw = keywordSignal(text);
  const scores = interestScores(kw, semantic);
  const slots = readSlots(text);
  const interests = ["R", "R", "I", "I", "A", "A", "S", "S", "E", "E", "C", "C"].map((k) => Math.round(scores[k] * 100) / 100);
  const profile = { interests, stage: slots.stage || "10", ...slots };
  if (profile.stage !== "10" && !profile.stream) profile.stage = "10"; // unknown stream → show all streams
  const top = RIASEC.filter((t) => scores[t] > 0.56).sort((a, b) => scores[b] - scores[a]).slice(0, 2);
  const understood = [
    top.length ? `you enjoy ${top.map((t) => NAMES[t]).join(" and ")}` : "your interests are mixed (the quiz can sharpen this)",
    slots.stream && `stream: ${slots.stream === "COM" ? "Commerce" : slots.stream === "ARTS" ? "Arts" : slots.stream}`,
    slots.budget && `budget: ${{ low: "under ₹2 lakh", mid: "₹2–5 lakh", high: "₹5–15 lakh", any: "flexible" }[slots.budget]}`,
    slots.exams && (slots.exams === "avoid" ? "you'd rather avoid tough entrance exams" : "you're up for entrance exams"),
    slots.govt && (slots.govt === "yes" ? "a government job matters to you" : "you prefer the private sector"),
    slots.location && (slots.location === "abroad" ? "you're open to working abroad" : "you'd like to stay close to home"),
    slots.years === "short" && "you want to start earning soon",
  ].filter(Boolean);
  return { profile, scores, understood, summary: `From what you wrote: ${understood.join(" · ")}.` };
}

export { NAMES as INTEREST_NAMES };
