// Free "Ask Pathwise": answers questions straight from Pathwise's checked data, with no paid AI.
// 1. Retrieval: find the career(s) the question is about (name aliases in 4 languages + TF-IDF search,
//    optionally boosted by sentence-embedding similarity when the on-device model is loaded).
// 2. Intent: work out what is being asked (fees, salary, exams, years, Plan B, the job itself…).
// 3. Answer: fill a template from the data and the career graph. It can't invent anything, and when the
//    data doesn't cover a question (colleges, cut-offs, scholarships) it says so.
import { CAREERS, CAREER_BY_ID, STREAMS, STEPS } from "./data.js";
import { bestPath } from "./graph.js";
import { tokenize } from "./ml.js";
import { planB, fmt } from "./recommend.js";

// ---------- retrieval ----------
const DOCS = CAREERS.map((c) => tokenize([c.name, c.name, c.day, ...c.routes.flat().map((s) => `${STEPS[s].name} ${STEPS[s].exam || ""}`)].join(" ")));
const DF = new Map();
DOCS.forEach((d) => new Set(d).forEach((w) => DF.set(w, (DF.get(w) || 0) + 1)));

// TF-IDF keyword search over each career's name, description and courses.
export function retrieve(question, k = 4) {
  const q = new Set(tokenize(question));
  const scores = DOCS.map((d, i) => {
    let s = 0;
    for (const w of q) if (d.includes(w)) s += Math.log(CAREERS.length / DF.get(w)) * (1 + Math.log(d.filter((x) => x === w).length));
    return { id: CAREERS[i].id, s };
  });
  return scores.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.id);
}

// Everyday names for careers, including Hindi/Punjabi, so "daktar" or "ਵਕੀਲ" finds the right one.
const ALIASES = {
  doctor: ["doctor", "mbbs", "daktar", "doctors", "डॉक्टर", "ਡਾਕਟਰ"], dentist: ["dentist", "bds"], nurse: ["nurse", "nursing", "नर्स", "ਨਰਸ"],
  software: ["software", "coder", "programmer", "developer", "coding"], datasci: ["data scientist", "ai engineer", "machine learning", "data science"],
  cyber: ["cyber", "hacking", "hacker", "ethical hacking"], gamedev: ["game developer", "games", "gaming"],
  mech: ["mechanical"], civil: ["civil engineer"], electrical: ["electrical", "electronics"], architect: ["architect", "architecture"],
  ca: ["ca", "chartered accountant"], compsec: ["company secretary", "cs"], bankpo: ["bank", "banking", "po", "bank po", "बैंक", "ਬੈਂਕ"],
  ias: ["ias", "ips", "upsc", "collector", "dm"], pcs: ["pcs", "state civil"], police: ["police", "si", "sub inspector", "पुलिस", "ਪੁਲਿਸ"],
  teacher: ["teacher", "school teacher", "teaching", "शिक्षक", "ਅਧਿਆਪਕ"], professor: ["professor", "lecturer"],
  lawyer: ["lawyer", "law", "llb", "vakil", "advocate", "वकील", "ਵਕੀਲ"], pilot: ["pilot", "पायलट", "ਪਾਇਲਟ"],
  defence: ["army", "navy", "air force", "airforce", "nda", "fauj", "defence", "फौज", "ਫੌਜ"], merchant: ["merchant navy", "ship"],
  fashion: ["fashion"], interior: ["interior"], uxdesign: ["ux", "graphic designer", "graphic design", "ui"], animator: ["animation", "animator", "vfx"],
  creator: ["youtuber", "youtube", "film", "content creator", "filmmaker"], chef: ["chef", "hotel management", "cooking"],
  vet: ["vet", "veterinary", "animal doctor"], pharmacist: ["pharmacy", "pharmacist", "b pharm", "bpharm"], physio: ["physio", "physiotherapist", "physiotherapy"],
  journalist: ["journalist", "journalism", "news", "reporter"], psych: ["psychologist", "psychology", "counsellor"],
  fitness: ["fitness", "gym", "coach", "sports coach", "trainer"], agri: ["agriculture", "agri", "farming", "kheti"],
  biotech: ["biotech", "biotechnology"], scientist: ["scientist", "research scientist", "isro"], economist: ["economist", "economics"],
  actuary: ["actuary"], finance: ["investment banker", "financial analyst", "finance"], manager: ["mba", "manager", "business analyst"],
  marketer: ["digital marketing", "marketer", "marketing"], nutrition: ["nutritionist", "dietitian"], lab: ["lab technician", "mlt", "lab technologist"],
  socialwork: ["social work", "ngo"],
};

export function mentionedCareers(question) {
  const q = ` ${question.toLowerCase().replace(/[^\p{L}\p{M}\s]/gu, " ").replace(/\s+/g, " ")} `;
  const found = [];
  for (const [id, names] of Object.entries(ALIASES)) {
    const at = Math.min(...names.map((n) => { const i = /[a-z]/.test(n) ? q.indexOf(` ${n} `) : q.indexOf(n); return i < 0 ? Infinity : i; }));
    if (at < Infinity) found.push({ id, at });
  }
  for (const c of CAREERS) { const i = q.indexOf(` ${c.name.toLowerCase()} `); if (i >= 0 && !found.some((f) => f.id === c.id)) found.push({ id: c.id, at: i }); }
  return found.sort((a, b) => a.at - b.at).map((f) => f.id);
}

// ---------- intent ----------
const INTENTS = [
  ["notcovered", /college|colleges|cut ?off|cutoff|rank|ranking|scholarship|hostel|admission date|last date|syllabus|coaching|placement/],
  ["planb", /plan b|backup|bina|without|if i (fail|don't|dont)|nahi hua|nahi hota|not clear|alternative|alternatives|other option|ਬਿਨਾਂ|बिना/],
  ["compare", /\bvs\b|versus|better|compare|difference|ya phir|which is (better|best)/],
  ["salary", /salary|salaries|earn|earning|income|package|lpa|kamai|kamata|kamate|pay\b|paisa milta|तनख्वाह|ਤਨਖਾਹ|सैलरी|ਸੈਲਰੀ/],
  ["cost", /fee|fees|cost|kharcha|kharch|expense|expensive|cheap|kitna paisa|kitne paise|lakh lagenge|ਖਰਚਾ|खर्चा|फीस|ਫੀਸ/],
  ["exams", /exam|exams|entrance|test|neet|jee|clat|nata|nda|upsc|pariksha|परीक्षा|ਪ੍ਰੀਖਿਆ/],
  ["years", /how long|years|saal|kitne saal|duration|time lagta|time lagega|ਸਾਲ|साल/],
  ["route", /how (to|do i|can i) become|kaise bane|kaise banu|kaise ban|route|path|steps|after 12|12th ke baad|ਕਿਵੇਂ|कैसे/],
  ["day", /what (do|does) .* do|kya karte|kya karta|kaam kya|daily|day in|job like|work like/],
];
export function intentOf(question) {
  const q = question.toLowerCase();
  return INTENTS.find(([, re]) => re.test(q))?.[0] || "overview";
}
const EXAMS = [...new Set(Object.values(STEPS).map((s) => s.exam).filter(Boolean))];
const examIn = (q) => EXAMS.find((e) => e.split(/\s*\/\s*|\s+/).some((part) => part.length > 1 && new RegExp(`\\b${part.toLowerCase().replace(/[-]/g, "\\-")}\\b`).test(q.toLowerCase())));

// ---------- answer ----------
const lakh = ([lo, hi]) => (hi === 0 ? "free (you're paid during training)" : `about ₹${fmt(lo)}–${fmt(hi)} lakh`);
const lpa = ([lo, hi]) => `about ₹${fmt(lo)}–${fmt(hi)} LPA`;
const ALL = Object.keys(STREAMS);
const routeLine = (p) => `${p.steps.map((s) => s.name + (s.exam ? ` (${s.exam})` : "")).join(" → ")}: ${fmt(p.years)} years, ${lakh(p.cost)}`;

export function answer(graph, question, { contextIds = [], profile = null, semanticIds = [] } = {}) {
  const intent = intentOf(question);
  const named = mentionedCareers(question);
  let ids = [...new Set([...named, ...(named.length ? [] : semanticIds), ...(named.length ? [] : retrieve(question, 2)), ...(named.length ? [] : contextIds)])].filter((id) => CAREER_BY_ID[id]);
  if (!ids.length) ids = contextIds.filter((id) => CAREER_BY_ID[id]);
  const streams = profile && profile.stage !== "10" && profile.stream ? [profile.stream] : ALL;

  if (!ids.length) {
    return { careers: [], text: "I couldn't match that to any of Pathwise's 46 careers. Try naming a career (\"nurse salary\", \"CA kitne saal\"), or open All careers to browse. For colleges, cut-offs or scholarships, the official website or a school counsellor is the best source." };
  }
  const c = CAREER_BY_ID[ids[0]];
  const path = bestPath(graph, streams, c.id, "cost") || bestPath(graph, ALL, c.id, "cost");
  const fast = bestPath(graph, streams, c.id, "years") || path;
  const note = streams.length === 1 && !bestPath(graph, streams, c.id, "cost") ? ` (Not open from ${STREAMS[streams[0]]}; this route needs a different stream.)` : "";
  const exams = [...new Set(path.exams)];
  let text;
  switch (intent) {
    case "notcovered":
      text = `Pathwise doesn't track colleges, cut-offs, scholarships or dates, so please check the official website or a counsellor for that. What I can tell you about ${c.name}: the cheapest route is ${routeLine(path)}.`;
      break;
    case "compare": {
      const d = CAREER_BY_ID[ids[1]];
      if (!d) { text = `Which career should I compare ${c.name} with? You can also use the Compare page for a side-by-side table.`; break; }
      const pd = bestPath(graph, ALL, d.id, "cost");
      text = `${c.name}: ${fmt(path.years)} years, ${lakh(path.cost)}, starts at ${lpa(c.start)}, competition ${c.competition}/5.\n${d.name}: ${fmt(pd.years)} years, ${lakh(pd.cost)}, starts at ${lpa(d.start)}, competition ${d.competition}/5.\n"Better" depends on what you enjoy; the Compare page shows every row side by side.`;
      break;
    }
    case "salary":
      text = `${c.name} usually starts at ${lpa(c.start)}, and after about 5 years it's ${lpa(c.five)}. These are ranges; pay depends a lot on city, employer and skill.`;
      break;
    case "cost":
      text = `The cheapest route to ${c.name} costs ${lakh(path.cost)} in total: ${routeLine(path)}.${note} Government colleges are at the low end of the range, private ones at the high end.`;
      break;
    case "exams":
      text = exams.length ? `On the cheapest route to ${c.name}, the key exam${exams.length > 1 ? "s are" : " is"} ${exams.join(" and ")}. Competition is ${c.competition}/5.${note}` : `The cheapest route to ${c.name} has no make-or-break entrance exam. Competition is ${c.competition}/5.`;
      break;
    case "years":
      text = `The fastest route to ${c.name} takes about ${fmt(fast.years)} years after Class 12: ${routeLine(fast)}.${note}`;
      break;
    case "planb": {
      const blocked = examIn(question) || exams[0];
      if (!blocked) { text = `${c.name} has no make-or-break exam on its main route, so a Plan B is less critical. Similar careers are shown on its page.`; break; }
      const alts = planB(graph, profile || {}, c.id, blocked, 4);
      text = alts.length
        ? `If ${blocked} doesn't work out, careers close to ${c.name} that are still open:\n${alts.map((a) => `• ${a.career.name}: ${fmt(a.path.years)} years, ${lakh(a.path.cost)}`).join("\n")}`
        : `Without ${blocked}, Pathwise doesn't find a close alternative to ${c.name}. Talk to a counsellor about options.`;
      break;
    }
    case "day":
      text = `A day as a ${c.name}: ${c.day}`;
      break;
    default:
      text = `${c.name}: ${c.day}\nCheapest route: ${routeLine(path)}.${note}\nStarting pay ${lpa(c.start)}, ${lpa(c.five)} after about 5 years.`;
  }
  return { careers: ids.slice(0, 3), text, intent };
}
