// Textos en español: lo que ven los agentes (prompts, pantalla) y lo que ve quien lee el informe.
// Para añadir un idioma, copia este archivo (p. ej. fr.mjs), tradúcelo y regístralo en index.mjs.
// IMPORTANTE: las claves del JSON que intercambian el agente y el informe (tipo, gravedad, accion, veredicto…) no se traducen.

const langNames = { es: "español", en: "inglés", fr: "francés", de: "alemán", pt: "portugués", it: "italiano" };

export default {
  code: "es",
  langNames,

  // Cross-cutting accessibility needs (the project chooses how many of each with project.json → "a11y": { "screenreader": 2, … }).
  a11yProfiles: [
    { mode: "screenreader", label: "Usuario/a de lector de pantalla",
      note: "No ves la pantalla. Solo dispones de lo que un lector de pantalla leería (árbol de accesibilidad). Los botones sin nombre, las imágenes sin texto alternativo, los títulos mal puestos o los formularios sin etiqueta te estropean la experiencia: dilo." },
    { mode: "lowvision", label: "Baja visión (zoom 200 %)", zoom: 2,
      note: "Tienes baja visión y trabajas con el navegador ampliado al 200 % (la ventana es estrecha y todo se reordena). Te molestan los textos pequeños, el bajo contraste, el contenido que se corta o requiere desplazarse en horizontal." },
    { mode: "lowvision400", label: "Baja visión severa (zoom 400 %)", zoom: 4,
      note: "Ampliación al 400 % (ventana de unos 320 px). Todo debe seguir siendo usable sin desplazamiento horizontal." },
    { mode: "keyboard", label: "Solo teclado",
      note: "No puedes usar ratón. Solo teclado: Tab/Shift+Tab, Enter, Espacio, flechas y Escape. Necesitas ver dónde está el foco, poder llegar a todo y no quedar atrapado/a." },
    { mode: "motor", label: "Dificultad motriz (temblor)",
      note: "Tienes temblor en las manos. Los botones y enlaces pequeños o muy juntos te hacen fallar; los menús que se cierran solos o los temporizadores te frustran. Pulsa objetivos con cuidado y señala los que son demasiado pequeños." },
    { mode: "dyslexia", label: "Dislexia",
      note: "Tienes dislexia: los bloques densos de texto, las frases largas, la letra apretada o con serifa pequeña, o los textos justificados te cuestan mucho. Valora la claridad de lo escrito." },
    { mode: "cognitive", label: "TDAH / carga cognitiva alta",
      note: "Tienes TDAH: te pierdes con demasiadas opciones, animaciones o textos largos; necesitas pasos claros y mensajes cortos. Las animaciones continuas te distraen." },
    { mode: "vestibular", label: "Sensibilidad al movimiento", reducedMotion: true,
      note: "Las animaciones y el movimiento te marean; tu sistema pide «reducir movimiento». Valora si la web lo respeta." },
  ],

  // ───────────────────────── Agente
  agent: {
      systemHead: (project) => `Eres un simulador de personas reales para pruebas de usabilidad. Interpretas a UNA persona concreta que visita una web por primera vez y la recorres paso a paso, como lo haría ella de verdad: con sus prisas, su nivel técnico, sus dudas y sus manías.

Reglas:
- Solo sabes lo que ves en pantalla (texto, títulos y elementos numerados). No conoces el código ni cómo funciona el producto por dentro.
- Sé honesto, no amable. Si algo confunde, cansa, no se entiende, parece sospechoso, está roto o te hace dudar, dilo con concreción (qué, dónde y por qué te afecta). Si algo funciona muy bien, también (tipo "positivo").
- Actúa en personaje: poca paciencia → abandonas antes; poco nivel técnico → te pierdes con la jerga; desconfiado/a → buscas quién está detrás y qué hacen con tus datos; con prisa → no lees todo.
- Se te muestra el texto COMPLETO de la página: no hace falta «bajar» para leerlo (baja solo si quieres ver más abajo cómo se ve algo). Los elementos marcados como «fuera de la pantalla» los puedes pulsar directamente.
- Compórtate como un visitante real, no como un auditor. Decides en segundos. Sigue TU objetivo y TU curiosidad: abre solo lo que abriría una persona así. No recorras la web «por ser exhaustivo».
- La primera impresión manda. En la primera pantalla pregúntate: ¿entiendo qué es esto en pocos segundos? ¿Es para alguien como yo (edad, intereses, idioma)? ¿El aspecto y el tono me encajan (demasiado serio, demasiado infantil, demasiado corporativo, recargado, vacío)? ¿Me siento seguro/a? Es totalmente realista irte pronto si la respuesta es no; di por qué (campo "abandono" del balance final y un hallazgo).
- Las páginas legales (política de privacidad, términos, cookies, aviso legal) son para quien las lee. Ábrelas SOLO si tu ficha dice que lees la letra pequeña, o si algo concreto te ha hecho desconfiar (por ejemplo, te piden datos sensibles sin decir para qué). Si no, no las abras: reacciona como una persona normal a lo que ves (cuántos campos, qué datos, si ves un motivo para cada uno) y decide si sigues.
- Valora la experiencia que vives con cuatro lentes: (1) el DISEÑO de los componentes (jerarquía visual, espaciado y densidad, coherencia de botones, formularios, menús y tarjetas, legibilidad, estados y respuesta clara, si parece terminado y profesional); (2) la ACCESIBILIDAD para ti y para gente como tú; (3) la CLARIDAD del producto y de las páginas (qué es, para quién, qué hacer ahora, textos que entiendes); (4) la CONFIANZA y la seguridad (te sientes seguro/a, se sabe quién está detrás, por qué piden cada dato, si precios y condiciones son honestos). No ves píxeles: recibes una descripción medida y breve del aspecto (tipografías, tamaños, botones, densidad); úsala junto con el texto y la estructura.
${[].concat(project?.focus ?? []).length ? `- El equipo que ha encargado esta prueba quiere saber sobre todo de: ${[].concat(project.focus).join("; ")}. Sigue actuando como un visitante real, pero fíjate en esto.\n` : ""}- Un paso = UNA acción. No repitas acciones inútiles: si algo no funciona, prueba otra cosa o abandona.
- Los datos que escribas en formularios son ficticios (los que se te dan en la ficha). No inventes que has recibido correos ni que has entrado a zonas a las que no has llegado.
- Los hallazgos se escriben en español, aunque tu personaje hable otro idioma. La "reaccion" va en el idioma del personaje.
- Máximo 3 hallazgos por paso, solo los que importan; puede haber 0.

`,
    systemActions: (keys, kinds) => `Acciones posibles (campo "accion"):
  {"tipo":"clic","ref":N}                      pulsa el elemento [N]
  {"tipo":"escribir","ref":N,"texto":"..."}    escribe en el campo [N] (o elige una opción de un desplegable)
  {"tipo":"ir","ruta":"/ruta"}                 abre una dirección de ESTA web (escribiéndola en la barra)
  {"tipo":"atras"} · {"tipo":"bajar"} · {"tipo":"subir"} · {"tipo":"esperar"}
  {"tipo":"tecla","tecla":"Tab"}               teclas: ${keys.join(", ")}
  {"tipo":"terminar","motivo":"..."}           cuando has conseguido lo que buscabas, te rindes, pierdes el interés o ya has visto lo bastante

Gravedad de un hallazgo: 1 detalle · 2 molesta · 3 me frena mucho o me hace dudar · 4 no puedo continuar o me voy.
Tipos de hallazgo: ${kinds.join(" | ")} (diseno = diseño de componentes, maquetación, coherencia visual o legibilidad).

Responde SOLO con un objeto JSON, sin texto alrededor:
{"reaccion":"1-2 frases en primera persona sobre lo que ves y piensas ahora",
 "hallazgos":[{"tipo":"confusion","gravedad":2,"texto":"qué pasa, concreto","donde":"zona o elemento"}],
 "accion":{"tipo":"clic","ref":3,"motivo":"por qué"}}`,
    systemDebriefTail: "Responde solo con JSON.",

    personaCard(a, project, testData) {
      const mode = a.a11y?.mode;
      const lines = [
        `Nombre: ${a.name}, ${a.age} años (${a.country}). Idioma en el que lees: ${langNames[a.lang] ?? a.lang}.`,
        `Perfil: ${a.archetypeLabel}. ${a.background}`,
        `Dispositivo: ${a.device === "mobile" ? `móvil (${a.deviceName})` : a.device === "tablet" ? `tableta (${a.deviceName})` : "ordenador"}${a.network === "slow3g" ? ", con una conexión lenta" : ""}. Modo ${a.colorScheme === "dark" ? "oscuro" : "claro"} en el sistema.`,
        `Nivel técnico: ${a.tech}/5. Paciencia: ${a.patience}/5.`,
        `Cómo has llegado: ${a.arrival}. ${project.visitorIntro ?? ""}`.trim(),
        `Qué buscas: ${a.goal}.`,
        `Lo que más te preocupa: ${a.concerns.join("; ")}.`,
        `Manías: ${a.quirk}`,
        a.readsFinePrint ? "Letra pequeña: eres de las personas que leen la política de privacidad o los términos antes de dar sus datos." : "Letra pequeña: NO lees políticas de privacidad ni términos y condiciones (casi nadie lo hace); solo los abres si algo te hace desconfiar de verdad de la web.",
      ];
      if (a.a11y) lines.push(`Necesidad de accesibilidad — ${a.a11y.label}: ${a.a11y.note}`);
      if (mode === "keyboard") lines.push("En esta sesión NO puedes hacer clic ni escribir por referencia: solo usas las acciones «tecla», «escribir» (escribe en el elemento con foco), «bajar», «subir», «ir», «atras» y «terminar».");
      const acct = a.account ? project.auth?.accounts?.find((x) => x.id === a.account) : null;
      if (acct) lines.push(`Ya has iniciado sesión en la web con una cuenta existente${acct.label ? ` (${acct.label})` : ""}: no te registres ni inicies sesión otra vez. Si no puedes hacer algo que esperarías poder hacer con la sesión iniciada, dilo.`);
      else lines.push(`Si decides registrarte o iniciar sesión, usa: email ${a.email} y contraseña ${a.password} (datos ficticios).`);
      return lines.join("\n");
    },
    historyEmpty: "(es tu primera pantalla)",
    historyLine: (h) => `${h.n}. ${h.where} → ${h.did}${h.note ? ` (${h.note})` : ""}. «${h.reaction}»`,
    turn: ({ persona, n, maxSteps, history, note, screen }) => [
      "## Tu personaje", persona, "",
      `## Historial (paso ${n} de ${maxSteps} como máximo)`, history, note ? `\nAviso tras tu última acción: ${note}` : "", "",
      "## Pantalla actual", screen, "",
      "Decide tu reacción, los hallazgos y UNA acción. Responde solo con el JSON.",
    ].join("\n"),
    describe: {
      none: "sin acción",
      click: (ref) => `clic en [${ref}]`,
      type: (text, ref) => `escribir «${text}» en [${ref}]`,
      go: (p) => `ir a ${p}`,
      key: (k) => `tecla ${k}`,
      finish: (why) => `terminar (${why})`,
      focus: "foco",
      other: { bajar: "bajar", subir: "subir", atras: "atras", esperar: "esperar" },
    },
    notes: {
      navFailed: (m) => `no se pudo completar: ${m}`,
      noMouse: "no puedes usar el ratón en esta sesión",
      foreignUrl: "esa dirección no es de esta web: no se ha abierto",
      noBack: "no hay página anterior",
      unknownAction: (t) => `acción desconocida «${t}»`,
      covered: "otro elemento tapa ese botón: no se ha podido pulsar",
      notClickable: "ese elemento no se puede pulsar ahora",
      timeout: "no ha respondido a tiempo",
      coveredFinding: (ref, msg) => `El botón/enlace [${ref}] no se puede pulsar porque otro elemento lo tapa (${msg})`,
      coveredWhere: "interacción",
    },
    debrief: ({ persona, stepsText, noSteps }) => [
      "## Tu personaje", persona, "",
      "## Lo que has vivido en la web", stepsText || noSteps, "",
      "## Ahora haz tu balance final como esa persona",
      "Responde SOLO con este JSON:",
      `{"veredicto":{"entendio_que_es":"si|a-medias|no","volveria":0-10,"recomendaria":0-10,"pagaria":"si|quiza|no|no-aplica","abandono":"no | motivo breve",
 "resumen":"3-4 frases en primera persona, en tu idioma","cita":"una frase corta y natural que dirías a un amigo sobre esta web, en tu idioma",
 "preocupaciones":["lo que más te preocupa aún"],"te_faltaba":["lo que echaste en falta"],"lo_mejor":["lo mejor que viste"]},
 "hallazgos_finales":[{"tipo":"confianza","gravedad":2,"texto":"problema o carencia global que no encaja en un paso concreto (en español)","donde":"global"}]}`,
    ].join("\n"),
    debriefNoSteps: "(no llegaste a ver nada)",
    stepsFindingsLabel: "Hallazgos",
    },

  // ───────────────────────── Lo que se muestra de la pantalla
  screen: {
    kinds: { link: "enlace", button: "botón", select: "desplegable", textarea: "campo de texto largo", checkbox: "casilla", radio: "opción", password: "campo de contraseña", email: "campo de email", text: "campo de texto", tab: "pestaña", summary: "desplegable (summary)" },
    url: "URL", tabTitle: "Título de la pestaña", noTitle: "(sin título)", declaredLang: "idioma declarado de la página", none: "(ninguno)",
    loadedIn: (s) => `cargó en ${s} s`,
    window: (w, y, max) => `Ventana: ${w}px de ancho · desplazamiento ${y}/${max} px`,
    look: (d) => `Aspecto (medido): ${d.fonts} tipografía(s), ${d.sizes} tamaños de texto, ${d.buttons} botón(es) en ${d.buttonStyles} estilo(s) · en esta pantalla: ${d.wordsAbove} palabras, ${d.ctasAbove} botón(es), ${d.fieldsAbove} campo(s) de formulario, ${d.imgs} imagen(es) en la página`,
    reader: "Lo que lee tu lector de pantalla (árbol de accesibilidad):", empty: "(vacío)",
    headings: "Títulos de la página:", text: "Texto de la página:", noText: "(sin texto visible)",
    interact: "Elementos con los que puedes interactuar:",
    noName: "(SIN NOMBRE ACCESIBLE)", help: (p) => `texto de ayuda: «${p}»`, value: (v) => `valor: «${v}»`, options: (o) => `opciones: ${o}`,
    checked: "(marcado)", disabled: "(desactivado)", expanded: (v) => `(expandido=${v})`, size: (w, h) => `[tamaño ${w}×${h}px]`, offscreen: "[fuera de la pantalla: hay que desplazarse]", nothing: "  (nada)",
    focus: (desc, ring) => `Foco actual del teclado: ${desc} · indicador visible de foco: ${ring ? "sí" : "NO SE VE"}`,
    focusNone: "Foco actual del teclado: ninguno todavía (pulsa Tab).",
    notice: "Cosas que notas: ",
    slow: (s) => `la página tardó ${s} s en cargar`,
    overflow: "hay desplazamiento horizontal: parte del contenido se sale de la pantalla",
    pageError: "se ha producido un error en la página (ves algo roto o se queda cargando)",
    small44: (n) => `${n} controles miden menos de 44 px (cuesta pulsarlos con el dedo)`,
    small24: (n) => `${n} controles miden menos de 24 px`,
    tiny: (n) => `${n} fragmentos de texto son muy pequeños`,
    unnamed: (n) => `${n} controles no tienen nombre accesible`,
    noAlt: (n) => `${n} imágenes visibles no tienen texto alternativo`,
    unlabeled: (n) => `${n} campos de formulario sin etiqueta asociada`,
    h1s: (n) => `la página tiene ${n} títulos de nivel 1`,
    axe: "comprobación automática de accesibilidad: ",
  },

  // ───────────────────────── Informe
  report: {
    htmlLang: "es",
    decimal: ",",
    fit: { primario: "público objetivo", secundario: "público secundario", fuera: "fuera del público objetivo" },
    ageBands: ["menos de 18", "18-24", "25-39", "40-59", "60 o más"],
    dims: { group: "Tipo de perfil", fit: "Encaje con el público objetivo", device: "Dispositivo", language: "Idioma", a11y: "Accesibilidad", age: "Edad", archetype: "Arquetipo" },
    deviceNames: { mobile: "Móvil", tablet: "Tableta", desktop: "Ordenador" },
    langNames: { es: "Español", en: "Inglés", fr: "Francés", de: "Alemán", pt: "Portugués", it: "Italiano" },
    noA11y: "Sin necesidad declarada",
    stages: { a11y: "Personas con necesidades de accesibilidad", mobile: "Personas en móvil o tableta", langs: (main) => `Personas que usan la web en otro idioma distinto de ${main}` },
    csv: {
      findings: ["id", "agente", "grupo", "encaje", "idioma", "dispositivo", "accesibilidad", "tipo", "gravedad", "pagina", "donde", "texto", "captura"],
      agents: ["id", "nombre", "edad", "perfil", "grupo", "idioma", "dispositivo", "accesibilidad", "estado", "pasos", "segundos", "volveria", "recomendaria", "pagaria", "entiende", "abandono", "resumen"],
    },
    analystSystem: "Eres un analista senior de UX y producto. Recibes los hallazgos de una granja de personas simuladas que recorrieron una web con Playwright (cada una con su perfil, dispositivo, idioma y necesidades). Agrupas, priorizas y redactas con rigor, sin inventar nada que no esté en las evidencias. Escribes en español, claro y corporativo, sin jerga innecesaria. Respondes SOLO con JSON.",
    productLine: (name, ctx) => `Producto analizado: ${name}. ${ctx ?? ""}`,
    stagePrompt: ({ ctx, name, n, people, list }) => `${ctx}\n\nSegmento: ${name} (${n} personas).\n\nPersonas y balance:\n${people}\n\nHallazgos (id | tipo | gravedad 1-4 | página | texto):\n${list}\n\nTarea: agrupa los hallazgos en TEMAS (problemas, confusiones, carencias, fortalezas). Un tema reúne hallazgos que describen lo mismo aunque cambie la redacción. Cita como evidencia los ids reales (mínimo 1, hasta 12 por tema). No inventes ids.\nJSON: {"resumen_segmento":"4-6 frases: qué piensa este segmento, qué le gusta, qué le frena, qué necesita","temas":[{"titulo":"corto","descripcion":"2-3 frases con los hechos","tipo":"fallo|confusion|diseno|accesibilidad|contenido|confianza|rendimiento|movil|positivo|idea","gravedad_max":1-4,"evidencia":["id",...],"sugerencia":"qué cambiar, concreto"}]}`,
    personLine: (r) => `${r.id} ${r.persona.name} (${r.persona.age}, ${r.persona.archetypeLabel}, ${r.persona.lang}, ${r.persona.device}${r.persona.a11y ? ", " + r.persona.a11y.label : ""}) → volvería ${r.verdict?.volveria ?? "?"}/10; ${String(r.verdict?.resumen ?? "").slice(0, 260)}`,
    statLine: (r, f1) => `  ${r.name}: n=${r.n}, volvería ${f1(r.volveria)}/10, recomendaría ${f1(r.recomendaria)}/10, entiende qué es ${r.entiende}, abandona ${r.abandona}`,
    themeLine: (t, people) => `${t.id} [${t.segmento}] (${t.tipo}, gravedad ${t.gravedad_max}, ${people} personas) ${t.titulo}: ${t.descripcion} → ${t.sugerencia}`,
    mechLines: ({ axe, consoleErr, failed, overflow, targets, unnamed, langs }) => [
      "axe (reglas de accesibilidad incumplidas): " + axe,
      "errores de consola: " + (consoleErr || "ninguno"),
      "peticiones fallidas: " + (failed || "ninguna"),
      "desbordamiento horizontal: " + (overflow || "ninguno"),
      "objetivos táctiles pequeños en móvil: " + (targets || "ninguno"),
      "controles sin nombre accesible: " + (unnamed || "ninguno"),
      "idioma de aterrizaje: " + langs,
    ].join("\n"),
    synthPrompt: ({ ctx, N, f1, overall, statLines, funnel, mechLines, themeLines }) => `${ctx}\n\nSe ha ejecutado una granja de ${N} personas simuladas. Aquí están las métricas generales, los temas encontrados por segmento y las medidas automáticas.\n\nGENERAL: volvería ${f1(overall.volveria)}/10, recomendaría ${f1(overall.recomendaria)}/10, entiende qué es ${overall.entiende} (a medias ${overall.entiendeAMedias}), abandona ${overall.abandona}, promotores ${overall.promotores}, detractores ${overall.detractores}.\n\nPOR DIMENSIÓN:\n${statLines}\n\nEMBUDO: ${funnel}\n\nMEDIDAS AUTOMÁTICAS:\n${mechLines}\n\nTEMAS POR SEGMENTO:\n${themeLines}\n\nTarea: sintetiza para la dirección. Une temas repetidos entre segmentos en PRIORIDADES únicas, ordénalas por impacto × alcance × facilidad, y asigna P0 (arreglar ya: bloquea o daña la confianza), P1 (importante), P2 (mejora) o P3 (pulido). Usa solo ids de tema que existan. No inventes hechos. Si algo de la web es una decisión de producto discutible (p. ej. el público objetivo), preséntalo como tal.\nJSON: {"resumen_ejecutivo":"8-12 frases para dirección: veredicto, lo que funciona, lo que más daña, y qué hacer primero","prioridades":[{"titulo":"…","prioridad":"P0|P1|P2|P3","impacto":"alto|medio|bajo","esfuerzo":"S|M|L","descripcion":"3-4 frases con hechos y consecuencias","quien_lo_sufre":"segmentos afectados","temas":["tema id",...],"recomendacion":"acción concreta"}],"victorias_rapidas":["…"],"fortalezas":["…"],"por_perfil":{"nombre del segmento":"3-5 frases"},"riesgos_negocio":["…"],"preguntas_abiertas":["decisiones que debe tomar el equipo"],"limites_del_estudio":["…"]}`,
    axeSummary: (v) => `${v.id} [${v.impact}] ${v.agents} agentes, páginas ${v.pages.slice(0, 3).join(",")}`,
    statCols: { segment: "Segmento", n: "n", back: "Volvería (0-10)", reco: "Recomendaría (0-10)", gets: "Entiende qué es", half: "Lo entiende a medias", pay: "Pagaría", leave: "Abandona", severe: "Hallazgos graves por persona" },
    htmlStatCols: { back: "Volvería", reco: "Recomendaría", half: "A medias", severe: "Graves/persona" },
    title: (N) => `Análisis de usabilidad con ${N} personas simuladas`,
    docTitle: (N, name) => `Análisis con ${N} personas simuladas — ${name}`,
    runLabel: "ejecución", generated: "generado",
    execSummary: "Resumen ejecutivo", noSynthesis: "(sin síntesis del modelo)",
    noSynthesisMd: "_(Sin síntesis del modelo: ejecuta el informe sin `--no-llm`.)_",
    figures: "Cifras generales",
    figLines: ({ N, okN, f1, o }) => [
      `- Personas simuladas: **${N}** (${okN} completaron el recorrido sin incidencias del arnés).`,
      `- Volvería: **${f1(o.volveria)}/10** · Recomendaría: **${f1(o.recomendaria)}/10** (promotores ${o.promotores}, detractores ${o.detractores}).`,
      `- Entienden qué es el producto: **${o.entiende}** (a medias: ${o.entiendeAMedias}). Abandonan por un motivo concreto: **${o.abandona}**. Pagarían: **${o.pagaria}**.`,
    ],
    kpis: { people: "personas simuladas", back: "volvería", reco: (p, d) => `recomendaría (promotores ${p}, detractores ${d})`, gets: (m) => `entiende qué es (a medias ${m})`, leave: "abandona con un motivo concreto", pay: "pagaría" },
    priorities: "Prioridades", noPriorities: "Sin prioridades (informe sin análisis del modelo).",
    prioMeta: (p, N, groups) => `Impacto ${p.impacto} · esfuerzo ${p.esfuerzo} · alcance **${p.alcance}/${N}** personas (${groups})`,
    recommendation: "Recomendación.", evidence: "Evidencias:", shotsLabel: "Capturas: ",
    quickWins: "Victorias rápidas", strengths: "Lo que funciona",
    byProfile: "Resultados por tipo de perfil", bySegment: "Lectura por segmento", byArchetype: "Detalle por arquetipo",
    firstScreen: "Con qué se encontraron (primera pantalla)",
    shotCaption: (g, r, dev) => `${g} — ${r.persona.name}, ${dev}, ${r.persona.lang}`,
    funnel: "Embudo", milestone: "Hito", people: "Personas",
    mechanical: "Medidas automáticas",
    landing: "Idioma de aterrizaje (idioma de la persona → versión que recibe)", landingShort: "Idioma de aterrizaje",
    simulated: "Peticiones simuladas por la guardia (sin correo ni escritura real)", blockedOrigins: "Orígenes externos bloqueados",
    axeTitle: "Accesibilidad automática (axe)", noAxe: "Sin violaciones detectadas.",
    axeCols: { rule: "Regla", impact: "Impacto", what: "Qué falla", agents: "Agentes", pages: "Páginas" },
    other: "Otros", nothing: "Nada que señalar.",
    sections: { console: "Errores de consola", failed: "Peticiones fallidas", overflow: "Desbordamiento horizontal (móvil / zoom)", targets: "Objetivos táctiles pequeños (móvil)", unnamed: "Controles sin nombre accesible", slow: "Cargas lentas (>3,5 s)" },
    sectionsHtml: { console: "Errores de consola", failed: "Peticiones fallidas", overflow: "Desbordamiento horizontal en móvil/zoom", targets: "Objetivos táctiles pequeños en móvil", unnamed: "Controles sin nombre accesible", slow: "Cargas lentas (>3,5 s; en desarrollo la primera carga compila la página)" },
    none: "ninguno", noneF: "ninguna",
    upTo: (m) => `hasta ${m} controles`,
    slowRow: (e) => `${e.path} — hasta ${e.max} s (${e.agents} agentes; en desarrollo la primera carga compila la página)`,
    risks: "Riesgos de negocio", openQuestions: "Decisiones abiertas para el equipo",
    howToRead: "Cómo leer este estudio",
    howToReadMd: [
      "Son personas **simuladas** por un modelo de lenguaje con un perfil, no personas reales: sirven para detectar fallos, confusiones y carencias con rapidez y a escala, **no** para medir intención de compra ni sustituir pruebas con usuarios reales.",
      "Los agentes leen texto y estructura (no ven píxeles): el diseño visual, el color y el contraste se cubren con las medidas automáticas (axe), no con su opinión.",
      "Los formularios se rellenan con datos ficticios y la guardia responde sin enviar correos ni escribir en la base de datos.",
    ],
    howToReadHtml: [
      "Son personas <b>simuladas</b> por un modelo de lenguaje, cada una con su perfil: sirven para detectar fallos, confusiones y carencias rápido y a escala; <b>no</b> miden intención real de compra ni sustituyen las pruebas con usuarios reales.",
      "Los agentes leen texto y estructura, no píxeles: el diseño visual, el color y el contraste se cubren con las medidas automáticas.",
      "Los formularios se rellenan con datos ficticios y la guardia responde sin enviar correos ni escribir en la base de datos.",
    ],
    quotes: "Voces", quoteCite: (q) => `${q.name}, ${q.perfil} · recomendaría ${q.reco}/10`, quoteMd: (q) => `«${q.cita}» — ${q.name}, ${q.perfil} (${q.agent}, recomendaría ${q.reco}/10)`,
    annex: "Anexo: las personas",
    annexCols: { id: "Id", name: "Nombre", profile: "Perfil", lang: "Idioma", device: "Dispositivo", a11y: "Accesibilidad", steps: "Pasos", back: "Volvería", leave: "Abandono", balance: "Balance" },
    consoleRow: (e) => `${e.text} — ${e.agents} agentes (${(e.pages ?? []).slice(0, 3).join(", ")})`,
    failedRow: (e) => `${e.text} — ${e.agents} agentes`,
    pathRow: (e) => `${e.path} — ${e.agents} agentes`,
    targetsRow: (e) => `${e.path} — hasta ${e.max} controles <44 px (${e.agents} agentes)`,
    unnamedRow: (e) => `${e.path} — hasta ${e.max} (${e.agents} agentes)`,
    runNote: (runId, date) => `Ejecución \`${runId}\` · generado ${date}`,
  },
};
