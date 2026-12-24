// Profile generator: combines a project's archetypes with names, ages, devices and accessibility needs using a fixed
// seed (same result every time). Nothing here is specific to a project.

const NAMES = {
  es: { first: ["Lucía", "Martín", "Carmen", "Pablo", "Sofía", "Álvaro", "Marta", "Javier", "Laura", "Daniel", "Elena", "Adrián", "Paula", "Sergio", "Irene", "Hugo", "Nuria", "Rubén", "Claudia", "Iván", "Rosa", "Manuel", "Pilar", "José Luis", "Amparo", "Joan", "Aitana", "Mateo", "Noelia", "Gonzalo", "Yolanda", "Fernando", "Beatriz", "Raquel", "Alberto", "Inés", "Cristina", "Tomás", "Silvia", "Víctor"],
    last: ["García", "Martínez", "López", "Sánchez", "Pérez", "Gómez", "Ruiz", "Hernández", "Díaz", "Moreno", "Navarro", "Torres", "Ferrer", "Soler", "Iglesias", "Vidal", "Castro", "Ortega", "Marín", "Blasco", "Serrano", "Molina", "Gil", "Prieto"] },
  en: { first: ["Emma", "Oliver", "Priya", "James", "Aisha", "Daniel", "Chloe", "Liam", "Sarah", "Michael", "Ananya", "Tom", "Hannah", "Rahul", "Grace"],
    last: ["Smith", "Taylor", "Patel", "Brown", "Khan", "Wilson", "Evans", "Johnson", "Singh", "Clarke", "Walker", "Nguyen"] },
  de: { first: ["Lukas", "Anna", "Jonas", "Lena", "Felix", "Marie", "Paul", "Sophie", "Elias", "Hannah", "Moritz", "Laura"],
    last: ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Meyer", "Wagner", "Becker", "Hoffmann", "Koch"] },
  pt: { first: ["João", "Maria", "Pedro", "Ana", "Tiago", "Beatriz", "Rui", "Inês", "Miguel", "Carolina", "Lucas", "Fernanda"],
    last: ["Silva", "Santos", "Ferreira", "Pereira", "Oliveira", "Costa", "Rodrigues", "Martins", "Sousa", "Almeida"] },
  it: { first: ["Luca", "Giulia", "Marco", "Chiara", "Matteo", "Sara", "Andrea", "Francesca", "Davide", "Elena", "Alessandro", "Martina"],
    last: ["Rossi", "Russo", "Ferrari", "Esposito", "Bianchi", "Romano", "Colombo", "Ricci", "Marino", "Greco"] },
  fr: { first: ["Camille", "Louis", "Inès", "Hugo", "Léa", "Mathis", "Manon", "Julien", "Amina", "Théo", "Chloé", "Nicolas", "Sophie", "Karim"],
    last: ["Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Lefebvre", "Girard", "Benali", "Diallo", "Fontaine", "Roussel"] },
};
// Country names are stored in Spanish (historical) and translated for the prompt by the language pack (src/i18n/*.mjs → countries).
const COUNTRIES = { es: ["España", "España", "España", "España", "México", "Colombia", "Argentina"], en: ["Reino Unido", "Estados Unidos", "India", "Irlanda"], fr: ["Francia", "Bélgica", "Francia", "Marruecos"],
  de: ["Alemania", "Alemania", "Austria", "Suiza"], pt: ["Portugal", "Portugal", "Brasil"], it: ["Italia", "Italia", "Suiza"] };
const LOCALES = { es: "es-ES", en: "en-GB", fr: "fr-FR", de: "de-DE", pt: "pt-PT", it: "it-IT" };
const TZ = { es: "Europe/Madrid", en: "Europe/London", fr: "Europe/Paris", de: "Europe/Berlin", pt: "Europe/Lisbon", it: "Europe/Rome" };

const DESKTOP_VIEWPORTS = [[1920, 1080], [1536, 864], [1440, 900], [1366, 768], [1280, 720]];
const MOBILE_DEVICES = ["iPhone 13", "Pixel 7", "iPhone SE", "Galaxy S9+", "iPhone 12 Pro Max"];
const TABLET_DEVICES = ["iPad (gen 7)", "iPad Mini"];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const between = (r, [lo, hi]) => lo + Math.floor(r() * (hi - lo + 1));
function weighted(r, weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [k, w] of entries) { if ((x -= w) < 0) return k; }
  return entries[0][0];
}
function sample(r, arr, n) {
  const copy = [...arr];
  const out = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(r() * copy.length), 1)[0]);
  return out;
}
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");

export function generateProfiles({ archetypes, a11yProfiles = [], seed = 20261220, testData = {} }) {
  const emailDomain = testData.emailDomain ?? "example.com", password = testData.password ?? "Test-Password-2026!";
  const r = rng(seed);
  const rh = rng((seed ^ 0x9e3779b1) >>> 0); // separate stream for habits, so adding traits never reshuffles the people of an existing seed
  const used = new Set();
  const people = [];

  for (const a of archetypes) {
    for (let i = 0; i < a.count; i++) {
      const lang = weighted(r, a.langs);
      const pool = NAMES[lang];
      let name;
      do { name = `${pick(r, pool.first)} ${pick(r, pool.last)}`; } while (used.has(name));
      used.add(name);
      const device = weighted(r, a.devices);
      const mobile = device === "mobile";
      const tablet = !mobile && device === "desktop" && r() < 0.06;
      const age = between(r, a.age);
      const viewport = mobile ? null : tablet ? null : (() => { const [w, h] = pick(r, DESKTOP_VIEWPORTS); return { width: w, height: h }; })();
      people.push({
        archetype: a.id, archetypeLabel: a.label, group: a.group, fit: a.fit, _a11yOk: a.a11yOk,
        name, age, lang, country: pick(r, COUNTRIES[lang]), locale: LOCALES[lang], timezone: TZ[lang],
        device: tablet ? "tablet" : device, deviceName: mobile ? pick(r, MOBILE_DEVICES) : tablet ? pick(r, TABLET_DEVICES) : "Desktop", viewport,
        tech: between(r, a.tech), patience: between(r, a.patience),
        arrival: pick(r, a.arrival), goal: pick(r, a.goals), concerns: sample(r, a.concerns, 3),
        background: pick(r, a.background), quirk: pick(r, a.quirk),
        // Most people never open the privacy policy or terms: only some do (sceptics, careful or technical profiles). Archetypes can set
        // `finePrint` (0-1, chance that this person reads the legal pages); the default depends on the technical level.
        readsFinePrint: rh() < (a.finePrint ?? (a.tech?.[1] >= 4 ? 0.25 : 0.05)),
        colorScheme: age < 30 && r() < 0.4 ? "dark" : "light",
        network: mobile && r() < 0.15 ? "slow3g" : "normal",
        a11y: null,
      });
    }
  }

  // Cross-cutting accessibility assignment: only among archetypes that allow it, spread across groups.
  const eligible = people.map((p, i) => ({ p, i })).filter((x) => x.p._a11yOk);
  const shuffled = sample(r, eligible, eligible.length);
  const byGroupUsed = {};
  let cursor = 0;
  for (const prof of a11yProfiles) {
    for (let k = 0; k < prof.count; k++) {
      // Prefer groups that are still under-represented in accessibility.
      let best = -1, bestScore = 1e9;
      for (let j = cursor; j < shuffled.length; j++) {
        const x = shuffled[j];
        if (x.p.a11y) continue;
        const score = byGroupUsed[x.p.group] ?? 0;
        if (score < bestScore) { bestScore = score; best = j; }
      }
      if (best < 0) break;
      const x = shuffled[best];
      x.p.a11y = { mode: prof.mode, label: prof.label, note: prof.note, zoom: prof.zoom ?? 1, reducedMotion: !!prof.reducedMotion };
      byGroupUsed[x.p.group] = (byGroupUsed[x.p.group] ?? 0) + 1;
      // Screen reader, keyboard and low vision use a desktop; tremor often goes with a phone or tablet.
      if (["screenreader", "keyboard", "lowvision", "lowvision400"].includes(prof.mode)) { x.p.device = "desktop"; x.p.deviceName = "Desktop"; x.p.viewport ??= { width: 1280, height: 720 }; x.p.network = "normal"; }
    }
  }

  return people.map((p, n) => {
    const id = `a${String(n + 1).padStart(3, "0")}`;
    const { _a11yOk, ...rest } = p;
    return {
      id, ...rest,
      email: `${slug(p.name)}@${emailDomain}`, // example.com is reserved (RFC 2606): no real mailbox; the guard also never lets a send through
      password,
    };
  });
}

/** A small, varied sample for the pilot: covers groups, languages, mobile and accessibility modes. Generic: works with any archetypes. */
export function pilotSample(profiles, n = 6) {
  const picked = [];
  const take = (pred) => { const x = profiles.find((p) => !picked.includes(p) && pred(p)); if (x) picked.push(x); };
  for (const acc of [...new Set(profiles.map((p) => p.account).filter(Boolean))]) take((p) => p.account === acc && !p.a11y); // one per logged-in account
  take((p) => p.a11y?.mode === "screenreader");
  const mainLang = Object.entries(profiles.reduce((m, p) => ((m[p.lang] = (m[p.lang] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0]?.[0];
  for (const lang of [...new Set(profiles.map((p) => p.lang))].filter((l) => l !== mainLang)) take((p) => p.lang === lang); // one person per other language
  take((p) => p.device === "mobile");
  for (const g of [...new Set(profiles.map((p) => p.group))]) take((p) => p.group === g && !p.a11y); // one per group
  take((p) => p.a11y?.mode === "keyboard");
  for (const p of profiles) { if (picked.length >= n) break; if (!picked.includes(p)) picked.push(p); }
  return picked.slice(0, n);
}

export function distribution(profiles) {
  const count = (fn) => profiles.reduce((m, p) => { const k = fn(p); m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const age = (p) => (p.age < 18 ? "<18" : p.age < 25 ? "18-24" : p.age < 40 ? "25-39" : p.age < 60 ? "40-59" : "60+");
  return {
    total: profiles.length,
    group: count((p) => p.group), fit: count((p) => p.fit), language: count((p) => p.lang), device: count((p) => p.device),
    age: count(age), accessibility: count((p) => p.a11y?.mode ?? "none"),
  };
}
