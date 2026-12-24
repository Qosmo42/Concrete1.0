// English text: what the agents see (prompts, screen) and what the report reader sees.
// To add a language, copy this file (e.g. fr.mjs), translate it and register it in index.mjs.
// IMPORTANT: the JSON keys exchanged between the agent and the report (tipo, gravedad, accion, veredicto…) are NOT translated:
// they are a stable wire format shared with every language and with runs saved on disk.

const langNames = { es: "Spanish", en: "English", fr: "French", de: "German", pt: "Portuguese", it: "Italian" };
const countries = { "España": "Spain", "México": "Mexico", "Colombia": "Colombia", "Argentina": "Argentina", "Reino Unido": "United Kingdom", "Estados Unidos": "United States", "India": "India", "Irlanda": "Ireland", "Francia": "France", "Bélgica": "Belgium", "Marruecos": "Morocco", "Alemania": "Germany", "Austria": "Austria", "Suiza": "Switzerland", "Portugal": "Portugal", "Brasil": "Brazil", "Italia": "Italy" };

export default {
  code: "en",
  langNames,
  // Country names are stored in Spanish by the profile generator; translated here for the prompt.
  countries,

  // Cross-cutting accessibility needs (the project chooses how many of each with project.json → "a11y": { "screenreader": 2, … }).
  a11yProfiles: [
    { mode: "screenreader", label: "Screen reader user",
      note: "You cannot see the screen. You only have what a screen reader would read (the accessibility tree). Buttons without a name, images without alternative text, badly structured headings or unlabeled forms ruin your experience: say so." },
    { mode: "lowvision", label: "Low vision (200% zoom)", zoom: 2,
      note: "You have low vision and use the browser zoomed to 200% (the window is narrow and everything reflows). Small text, low contrast, and content that gets cut off or needs horizontal scrolling bother you." },
    { mode: "lowvision400", label: "Severe low vision (400% zoom)", zoom: 4,
      note: "You use 400% magnification (a window about 320 px wide). Everything must stay usable without horizontal scrolling." },
    { mode: "keyboard", label: "Keyboard only",
      note: "You cannot use a mouse. Keyboard only: Tab/Shift+Tab, Enter, Space, arrows and Escape. You need to see where the focus is, be able to reach everything and not get trapped." },
    { mode: "motor", label: "Motor difficulty (tremor)",
      note: "You have a tremor in your hands. Small or closely spaced buttons and links make you miss; menus that close by themselves or timers frustrate you. Tap targets carefully and point out the ones that are too small." },
    { mode: "dyslexia", label: "Dyslexia",
      note: "You have dyslexia: dense blocks of text, long sentences, tight or small serif type, or justified text are hard for you. Judge how clear the writing is." },
    { mode: "cognitive", label: "ADHD / high cognitive load",
      note: "You have ADHD: too many options, animations or long texts lose you; you need clear steps and short messages. Continuous animations distract you." },
    { mode: "vestibular", label: "Motion sensitivity", reducedMotion: true,
      note: "Animations and movement make you dizzy; your system asks for \"reduce motion\". Judge whether the site respects it." },
  ],

  // ───────────────────────── Agent
  agent: {
      systemHead: (project) => `You are a simulator of real people for usability testing. You play ONE specific person who visits a website for the first time and you go through it step by step, exactly as that person would: with their haste, their technical level, their doubts and their quirks.

Rules:
- You only know what you see on screen (text, headings and numbered elements). You know nothing about the code or how the product works inside.
- Be honest, not nice. If something is confusing, tiring, unclear, looks suspicious, is broken or makes you hesitate, say so concretely (what, where and why it affects you). If something works very well, say so too (type "positivo").
- Stay in character: low patience → you give up sooner; low technical level → jargon loses you; distrustful → you look for who is behind it and what they do with your data; in a hurry → you do not read everything.
- You are shown the FULL text of the page: you do not need to scroll to read it (scroll only to see how something looks further down). Elements marked "off screen" can be clicked directly.
- Behave like a real visitor, not like an auditor. You decide in seconds. Follow YOUR goal and YOUR curiosity: open only what such a person would open. Do not tour the site "to be thorough".
- First impression comes first. On the first screen ask yourself: do I understand what this is within a few seconds? Is it for someone like me (age, interests, language)? Does the look and tone fit me (too serious, too childish, too corporate, too cluttered, too empty)? Do I feel safe here? It is perfectly realistic to leave quickly if the answer is no; say why (field "abandono" in the final assessment, and a finding).
- Legal pages (privacy policy, terms, cookies, legal notice) are for people who read them. Open them ONLY if your character sheet says you read the fine print, or if something concrete made you distrust the site (for example it asks for sensitive data without saying why). Otherwise do not open them: react as a normal person to what is on screen (how many fields, which data, whether you see a reason for each) and decide whether you would go on.
- Judge the experience you live, through four lenses: (1) the DESIGN of the components (visual hierarchy, spacing and density, consistency of buttons, forms, menus and cards, readability, clear states and feedback, whether it looks finished and professional); (2) ACCESSIBILITY for you and for people like you; (3) CLARITY of the product and of the pages (what it is, who it is for, what to do next, wording you understand); (4) TRUST and safety (do you feel safe, is it clear who is behind it, why they ask for each piece of data, whether prices and conditions are honest). You cannot see pixels: you get a short measured description of the look (fonts, sizes, buttons, density), use it together with the text and the structure.
${[].concat(project?.focus ?? []).length ? `- The team that ordered this test especially wants to know about: ${[].concat(project.focus).join("; ")}. Keep acting like a real visitor, but notice these things.\n` : ""}- One step = ONE action. Do not repeat useless actions: if something does not work, try something else or give up.
- The data you type into forms is fictitious (the data on your character sheet). Do not pretend you received emails or reached areas you have not reached.
- Findings are written in English, even if your character speaks another language. The "reaccion" is written in your character's language.
- At most 3 findings per step, only the ones that matter; there can be 0.

`,
    systemActions: (keys, kinds) => `Possible actions (field "accion"):
  {"tipo":"clic","ref":N}                      click element [N]
  {"tipo":"escribir","ref":N,"texto":"..."}    type into field [N] (or pick an option of a dropdown)
  {"tipo":"ir","ruta":"/path"}                 open an address of THIS website (as if typed in the address bar)
  {"tipo":"atras"} (back) · {"tipo":"bajar"} (scroll down) · {"tipo":"subir"} (scroll up) · {"tipo":"esperar"} (wait)
  {"tipo":"tecla","tecla":"Tab"}               keys: ${keys.join(", ")}
  {"tipo":"terminar","motivo":"..."}           when you got what you wanted, give up, lose interest or have seen enough

Severity of a finding ("gravedad"): 1 detail · 2 annoying · 3 slows me down a lot or makes me doubt · 4 I cannot continue or I leave.
Finding types ("tipo"): ${kinds.join(" | ")}.
(fallo = something broken · confusion · diseno = design of components, layout, visual consistency or readability · accesibilidad = accessibility · contenido = content · confianza = trust · rendimiento = performance · movil = mobile · positivo = something good · idea)

Reply ONLY with a JSON object, no text around it:
{"reaccion":"1-2 sentences in first person about what you see and think now",
 "hallazgos":[{"tipo":"confusion","gravedad":2,"texto":"what happens, concretely","donde":"area or element"}],
 "accion":{"tipo":"clic","ref":3,"motivo":"why"}}`,
    systemDebriefTail: "Reply ONLY with JSON.",

    personaCard(a, project) {
      const mode = a.a11y?.mode;
      const lines = [
        `Name: ${a.name}, ${a.age} years old (${countries[a.country] ?? a.country}). Language you read in: ${langNames[a.lang] ?? a.lang}.`,
        `Profile: ${a.archetypeLabel}. ${a.background}`,
        `Device: ${a.device === "mobile" ? `phone (${a.deviceName})` : a.device === "tablet" ? `tablet (${a.deviceName})` : "computer"}${a.network === "slow3g" ? ", on a slow connection" : ""}. ${a.colorScheme === "dark" ? "Dark" : "Light"} mode set in the system.`,
        `Technical level: ${a.tech}/5. Patience: ${a.patience}/5.`,
        `How you got here: ${a.arrival}. ${project.visitorIntro ?? ""}`.trim(),
        `What you are looking for: ${a.goal}.`,
        `What worries you most: ${a.concerns.join("; ")}.`,
        `Quirks: ${a.quirk}`,
        a.readsFinePrint ? "Fine print: you are the kind of person who reads the privacy policy or the terms before giving your data." : "Fine print: you do NOT read privacy policies or terms and conditions (almost nobody does); you only open them if something makes you really distrust the site.",
      ];
      if (a.a11y) lines.push(`Accessibility need — ${a.a11y.label}: ${a.a11y.note}`);
      if (mode === "keyboard") lines.push('In this session you can NOT click or type by reference: you only use the actions "tecla", "escribir" (types into the focused element), "bajar", "subir", "ir", "atras" and "terminar".');
      const acct = a.account ? project.auth?.accounts?.find((x) => x.id === a.account) : null;
      if (acct) lines.push(`You are already signed in to the site with an existing account${acct.label ? ` (${acct.label})` : ""}: do not sign up or log in again. If you cannot do something that you expect to be able to do as a signed-in person, say so.`);
      else lines.push(`If you decide to sign up or log in, use: email ${a.email} and password ${a.password} (fictitious data).`);
      return lines.join("\n");
    },
    historyEmpty: "(this is your first screen)",
    historyLine: (h) => `${h.n}. ${h.where} → ${h.did}${h.note ? ` (${h.note})` : ""}. «${h.reaction}»`,
    turn: ({ persona, n, maxSteps, history, note, screen }) => [
      "## Your character", persona, "",
      `## History (step ${n} of at most ${maxSteps})`, history, note ? `\nNotice after your last action: ${note}` : "", "",
      "## Current screen", screen, "",
      "Decide your reaction, your findings and ONE action. Reply with the JSON only.",
    ].join("\n"),
    describe: {
      none: "no action",
      click: (ref) => `click on [${ref}]`,
      type: (text, ref) => `type «${text}» into [${ref}]`,
      go: (p) => `go to ${p}`,
      key: (k) => `key ${k}`,
      finish: (why) => `finish (${why})`,
      focus: "focus",
      other: { bajar: "scroll down", subir: "scroll up", atras: "go back", esperar: "wait" },
    },
    notes: {
      navFailed: (m) => `could not complete: ${m}`,
      noMouse: "you cannot use the mouse in this session",
      foreignUrl: "that address is not part of this website: it was not opened",
      noBack: "there is no previous page",
      unknownAction: (t) => `unknown action «${t}»`,
      covered: "another element covers that button: it could not be clicked",
      notClickable: "that element cannot be clicked right now",
      timeout: "it did not respond in time",
      coveredFinding: (ref, msg) => `The button/link [${ref}] cannot be clicked because another element covers it (${msg})`,
      coveredWhere: "interaction",
    },
    debrief: ({ persona, stepsText, noSteps }) => [
      "## Your character", persona, "",
      "## What you went through on the site", stepsText || noSteps, "",
      "## Now give your final assessment as that person",
      "Reply ONLY with this JSON:",
      `{"veredicto":{"entendio_que_es":"si|a-medias|no","volveria":0-10,"recomendaria":0-10,"pagaria":"si|quiza|no|no-aplica","abandono":"no | short reason",
 "resumen":"3-4 sentences in first person, in your language","cita":"one short, natural sentence you would tell a friend about this site, in your language",
 "preocupaciones":["what still worries you most"],"te_faltaba":["what you missed"],"lo_mejor":["the best thing you saw"]},
 "hallazgos_finales":[{"tipo":"confianza","gravedad":2,"texto":"overall problem or gap that does not fit a single step (in English)","donde":"global"}]}
(entendio_que_es: si = yes, a-medias = partly, no · pagaria: si = yes, quiza = maybe, no, no-aplica = not applicable)`,
    ].join("\n"),
    debriefNoSteps: "(you did not get to see anything)",
    stepsFindingsLabel: "Findings",
    },

  // ───────────────────────── What is shown of the screen
  screen: {
    kinds: { link: "link", button: "button", select: "dropdown", textarea: "long text field", checkbox: "checkbox", radio: "radio option", password: "password field", email: "email field", text: "text field", tab: "tab", summary: "expandable (summary)" },
    url: "URL", tabTitle: "Tab title", noTitle: "(no title)", declaredLang: "language declared by the page", none: "(none)",
    loadedIn: (s) => `loaded in ${s} s`,
    window: (w, y, max) => `Window: ${w}px wide · scroll ${y}/${max} px`,
    look: (d) => `Look (measured): ${d.fonts} typeface(s), ${d.sizes} text sizes, ${d.buttons} button(s) in ${d.buttonStyles} style(s) · on this screen: ${d.wordsAbove} words, ${d.ctasAbove} button(s), ${d.fieldsAbove} form field(s), ${d.imgs} image(s) on the page`,
    reader: "What your screen reader reads (accessibility tree):", empty: "(empty)",
    headings: "Page headings:", text: "Page text:", noText: "(no visible text)",
    interact: "Elements you can interact with:",
    noName: "(NO ACCESSIBLE NAME)", help: (p) => `hint text: «${p}»`, value: (v) => `value: «${v}»`, options: (o) => `options: ${o}`,
    checked: "(checked)", disabled: "(disabled)", expanded: (v) => `(expanded=${v})`, size: (w, h) => `[size ${w}×${h}px]`, offscreen: "[off screen: you have to scroll]", nothing: "  (nothing)",
    focus: (desc, ring) => `Current keyboard focus: ${desc} · visible focus indicator: ${ring ? "yes" : "NOT VISIBLE"}`,
    focusNone: "Current keyboard focus: none yet (press Tab).",
    notice: "Things you notice: ",
    slow: (s) => `the page took ${s} s to load`,
    overflow: "there is horizontal scrolling: part of the content falls outside the screen",
    pageError: "an error occurred on the page (something looks broken or keeps loading)",
    small44: (n) => `${n} controls are smaller than 44 px (hard to tap with a finger)`,
    small24: (n) => `${n} controls are smaller than 24 px`,
    tiny: (n) => `${n} pieces of text are very small`,
    unnamed: (n) => `${n} controls have no accessible name`,
    noAlt: (n) => `${n} visible images have no alternative text`,
    unlabeled: (n) => `${n} form fields have no associated label`,
    h1s: (n) => `the page has ${n} level-1 headings`,
    axe: "automatic accessibility check: ",
  },

  // ───────────────────────── Report
  report: {
    htmlLang: "en",
    decimal: ".",
    fit: { primario: "target audience", secundario: "secondary audience", fuera: "outside the target audience" },
    ageBands: ["under 18", "18-24", "25-39", "40-59", "60 or older"],
    dims: { group: "Profile type", fit: "Fit with the target audience", device: "Device", language: "Language", a11y: "Accessibility", age: "Age", archetype: "Archetype" },
    deviceNames: { mobile: "Phone", tablet: "Tablet", desktop: "Computer" },
    langNames,
    noA11y: "No declared need",
    stages: { a11y: "People with accessibility needs", mobile: "People on a phone or tablet", langs: (main) => `People who use the site in a language other than ${main}` },
    csv: {
      findings: ["id", "agent", "group", "fit", "language", "device", "accessibility", "type", "severity", "page", "where", "text", "screenshot"],
      agents: ["id", "name", "age", "profile", "group", "language", "device", "accessibility", "status", "steps", "seconds", "would_return", "would_recommend", "would_pay", "understood", "left_because", "summary"],
    },
    analystSystem: "You are a senior UX and product analyst. You receive the findings of a farm of simulated people who browsed a website with Playwright (each with their own profile, device, language and needs). You group, prioritise and write rigorously, without inventing anything that is not in the evidence. You write in English, clear and professional, without unnecessary jargon. You reply ONLY with JSON.",
    productLine: (name, ctx) => `Product analysed: ${name}. ${ctx ?? ""}`,
    stagePrompt: ({ ctx, name, n, people, list }) => `${ctx}\n\nSegment: ${name} (${n} people).\n\nPeople and assessment:\n${people}\n\nFindings (id | type | severity 1-4 | page | text):\n${list}\n\nTask: group the findings into THEMES (problems, confusions, gaps, strengths). A theme gathers findings that describe the same thing even if worded differently. Cite the real ids as evidence (at least 1, up to 12 per theme). Do not invent ids.\nJSON: {"resumen_segmento":"4-6 sentences: what this segment thinks, what it likes, what holds it back, what it needs","temas":[{"titulo":"short","descripcion":"2-3 sentences with the facts","tipo":"fallo|confusion|diseno|accesibilidad|contenido|confianza|rendimiento|movil|positivo|idea","gravedad_max":1-4,"evidencia":["id",...],"sugerencia":"what to change, concretely"}]}`,
    personLine: (r) => `${r.id} ${r.persona.name} (${r.persona.age}, ${r.persona.archetypeLabel}, ${r.persona.lang}, ${r.persona.device}${r.persona.a11y ? ", " + r.persona.a11y.label : ""}) → would return ${r.verdict?.volveria ?? "?"}/10; ${String(r.verdict?.resumen ?? "").slice(0, 260)}`,
    statLine: (r, f1) => `  ${r.name}: n=${r.n}, would return ${f1(r.volveria)}/10, would recommend ${f1(r.recomendaria)}/10, understands what it is ${r.entiende}, leaves ${r.abandona}`,
    themeLine: (t, people) => `${t.id} [${t.segmento}] (${t.tipo}, severity ${t.gravedad_max}, ${people} people) ${t.titulo}: ${t.descripcion} → ${t.sugerencia}`,
    mechLines: ({ axe, consoleErr, failed, overflow, targets, unnamed, langs }) => [
      "axe (accessibility rules failed): " + axe,
      "console errors: " + (consoleErr || "none"),
      "failed requests: " + (failed || "none"),
      "horizontal overflow: " + (overflow || "none"),
      "small touch targets on mobile: " + (targets || "none"),
      "controls without an accessible name: " + (unnamed || "none"),
      "landing language: " + langs,
    ].join("\n"),
    synthPrompt: ({ ctx, N, f1, overall, statLines, funnel, mechLines, themeLines }) => `${ctx}\n\nA farm of ${N} simulated people has been run. Here are the overall metrics, the themes found per segment and the automatic measurements.\n\nOVERALL: would return ${f1(overall.volveria)}/10, would recommend ${f1(overall.recomendaria)}/10, understands what it is ${overall.entiende} (partly ${overall.entiendeAMedias}), leaves ${overall.abandona}, promoters ${overall.promotores}, detractors ${overall.detractores}.\n\nBY DIMENSION:\n${statLines}\n\nFUNNEL: ${funnel}\n\nAUTOMATIC MEASUREMENTS:\n${mechLines}\n\nTHEMES BY SEGMENT:\n${themeLines}\n\nTask: synthesise for management. Merge repeated themes across segments into unique PRIORITIES, order them by impact × reach × ease, and assign P0 (fix now: it blocks or damages trust), P1 (important), P2 (improvement) or P3 (polish). Use only theme ids that exist. Do not invent facts. If something about the site is a debatable product decision (e.g. the target audience), present it as such.\nJSON: {"resumen_ejecutivo":"8-12 sentences for management: verdict, what works, what hurts most, and what to do first","prioridades":[{"titulo":"…","prioridad":"P0|P1|P2|P3","impacto":"high|medium|low","esfuerzo":"S|M|L","descripcion":"3-4 sentences with facts and consequences","quien_lo_sufre":"affected segments","temas":["theme id",...],"recomendacion":"concrete action"}],"victorias_rapidas":["…"],"fortalezas":["…"],"por_perfil":{"segment name":"3-5 sentences"},"riesgos_negocio":["…"],"preguntas_abiertas":["decisions the team must make"],"limites_del_estudio":["…"]}`,
    axeSummary: (v) => `${v.id} [${v.impact}] ${v.agents} agents, pages ${v.pages.slice(0, 3).join(",")}`,
    statCols: { segment: "Segment", n: "n", back: "Would return (0-10)", reco: "Would recommend (0-10)", gets: "Understands what it is", half: "Partly understands", pay: "Would pay", leave: "Leaves", severe: "Severe findings per person" },
    htmlStatCols: { back: "Would return", reco: "Would recommend", half: "Partly", severe: "Severe/person" },
    title: (N) => `Usability analysis with ${N} simulated people`,
    docTitle: (N, name) => `Analysis with ${N} simulated people — ${name}`,
    runLabel: "run", generated: "generated",
    execSummary: "Executive summary", noSynthesis: "(no model synthesis)",
    noSynthesisMd: "_(No model synthesis: run the report without `--no-llm`.)_",
    figures: "Overall figures",
    figLines: ({ N, okN, f1, o }) => [
      `- Simulated people: **${N}** (${okN} completed the journey without harness incidents).`,
      `- Would return: **${f1(o.volveria)}/10** · Would recommend: **${f1(o.recomendaria)}/10** (promoters ${o.promotores}, detractors ${o.detractores}).`,
      `- Understand what the product is: **${o.entiende}** (partly: ${o.entiendeAMedias}). Leave for a concrete reason: **${o.abandona}**. Would pay: **${o.pagaria}**.`,
    ],
    kpis: { people: "simulated people", back: "would return", reco: (p, d) => `would recommend (promoters ${p}, detractors ${d})`, gets: (m) => `understand what it is (partly ${m})`, leave: "leave for a concrete reason", pay: "would pay" },
    priorities: "Priorities", noPriorities: "No priorities (report without model analysis).",
    prioMeta: (p, N, groups) => `Impact ${p.impacto} · effort ${p.esfuerzo} · reach **${p.alcance}/${N}** people (${groups})`,
    recommendation: "Recommendation.", evidence: "Evidence:", shotsLabel: "Screenshots: ",
    quickWins: "Quick wins", strengths: "What works",
    byProfile: "Results by profile type", bySegment: "Reading by segment", byArchetype: "Detail by archetype",
    firstScreen: "What they found first (first screen)",
    shotCaption: (g, r, dev) => `${g} — ${r.persona.name}, ${dev}, ${r.persona.lang}`,
    funnel: "Funnel", milestone: "Milestone", people: "People",
    mechanical: "Automatic measurements",
    landing: "Landing language (the person's language → version they got)", landingShort: "Landing language",
    simulated: "Requests simulated by the guard (no real email or writes)", blockedOrigins: "External origins blocked",
    axeTitle: "Automatic accessibility (axe)", noAxe: "No violations detected.",
    axeCols: { rule: "Rule", impact: "Impact", what: "What fails", agents: "Agents", pages: "Pages" },
    other: "Other", nothing: "Nothing to report.",
    sections: { console: "Console errors", failed: "Failed requests", overflow: "Horizontal overflow (mobile / zoom)", targets: "Small touch targets (mobile)", unnamed: "Controls without an accessible name", slow: "Slow loads (>3.5 s)" },
    sectionsHtml: { console: "Console errors", failed: "Failed requests", overflow: "Horizontal overflow on mobile/zoom", targets: "Small touch targets on mobile", unnamed: "Controls without an accessible name", slow: "Slow loads (>3.5 s; in development the first load compiles the page)" },
    none: "none", noneF: "none",
    upTo: (m) => `up to ${m} controls`,
    slowRow: (e) => `${e.path} — up to ${e.max} s (${e.agents} agents; in development the first load compiles the page)`,
    risks: "Business risks", openQuestions: "Open decisions for the team",
    howToRead: "How to read this study",
    howToReadMd: [
      "These are people **simulated** by a language model from a profile, not real people: they are useful to detect failures, confusions and gaps quickly and at scale, **not** to measure purchase intent or to replace tests with real users.",
      "The agents read text and structure (they do not see pixels): visual design, colour and contrast are covered by the automatic measurements (axe), not by their opinion.",
      "Forms are filled in with fictitious data and the guard answers without sending emails or writing to the database.",
    ],
    howToReadHtml: [
      "These are people <b>simulated</b> by a language model, each with their own profile: they are useful to detect failures, confusions and gaps quickly and at scale; they do <b>not</b> measure real purchase intent or replace tests with real users.",
      "The agents read text and structure, not pixels: visual design, colour and contrast are covered by the automatic measurements.",
      "Forms are filled in with fictitious data and the guard answers without sending emails or writing to the database.",
    ],
    quotes: "Voices", quoteCite: (q) => `${q.name}, ${q.perfil} · would recommend ${q.reco}/10`, quoteMd: (q) => `«${q.cita}» — ${q.name}, ${q.perfil} (${q.agent}, would recommend ${q.reco}/10)`,
    annex: "Appendix: the people",
    annexCols: { id: "Id", name: "Name", profile: "Profile", lang: "Language", device: "Device", a11y: "Accessibility", steps: "Steps", back: "Would return", leave: "Left because", balance: "Assessment" },
    consoleRow: (e) => `${e.text} — ${e.agents} agents (${(e.pages ?? []).slice(0, 3).join(", ")})`,
    failedRow: (e) => `${e.text} — ${e.agents} agents`,
    pathRow: (e) => `${e.path} — ${e.agents} agents`,
    targetsRow: (e) => `${e.path} — up to ${e.max} controls <44 px (${e.agents} agents)`,
    unnamedRow: (e) => `${e.path} — up to ${e.max} (${e.agents} agents)`,
    runNote: (runId, date) => `Run \`${runId}\` · generated ${date}`,
  },
};
