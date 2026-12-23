/**
 * Shiro-ls — Interfaz Conversacional Minimalista (Vanilla JS)
 * Streaming SSE nativo (/preguntar/stream), menús desplegables accesibles,
 * historial multi-turno interactivo y transiciones suaves fade in-out.
 */
(() => {
  "use strict";

  const BADGE_CLASSES = {
    illustrator: "badge-ai",
    photoshop: "badge-ps",
    indesign: "badge-id",
    todos: "badge-all",
  };

  const PROGRAM_NAMES = {
    illustrator: "Illustrator",
    photoshop: "Photoshop",
    indesign: "InDesign",
    todos: "Todos",
  };

  const PROGRAM_BADGES = {
    illustrator: "Ai",
    photoshop: "Ps",
    indesign: "Id",
    todos: "All",
  };

  const PROGRAM_EMPTY_TITLES = {
    illustrator: "¿Qué necesitas hacer en Illustrator?",
    photoshop: "¿Qué necesitas hacer en Photoshop?",
    indesign: "¿Qué necesitas hacer en InDesign?",
    todos: "¿Qué necesitas hacer en Adobe?",
  };

  const PROGRAM_FAVICON_THEME = {
    illustrator: { stroke: "#c45500", earShade: "#fff4e8" },
    photoshop: { stroke: "#0072ce", earShade: "#ebf6ff" },
    indesign: { stroke: "#c81d52", earShade: "#fff0f4" },
    todos: { stroke: "#0b2f70", earShade: "#eef3fa" },
    neutral: { stroke: "#3c4350", earShade: "#e2e5ec" },
  };

  const FALLBACK_FAQS_BY_PROGRAM = {
    illustrator: [
      "cómo poner o quitar la cuadrícula de perspectiva en illustrator",
      "cómo mover solo una esquina o un punto de una figura",
      "cómo seleccionar todas las figuras del mismo color",
      "cómo vectorizar o calcar un dibujo con curvas",
      "cómo exportar mi proyecto en png o pdf",
    ],
    photoshop: [
      "cómo quitar el fondo de una imagen en photoshop",
      "cómo usar máscaras de capa sin borrar la foto",
      "cómo cambiar el tamaño de un lienzo sin deformar",
      "cómo corregir el color y brillo de una fotografía",
    ],
    indesign: [
      "cómo configurar márgenes y columnas en indesign",
      "cómo numerar páginas automáticamente con páginas maestras",
      "cómo ajustar texto alrededor de una imagen",
      "cómo exportar un archivo listo para imprenta en pdf",
    ],
  };

  const STORAGE_PROGRAM_KEY = "shiro_programa_activo";
  const STORAGE_OS_KEY = "shiro_so_activo";
  const VALID_PROGRAMS = new Set(["illustrator", "photoshop", "indesign", "todos"]);
  const MAX_PROFUNDIDAD_RESCATE = 4;
  const VIEW_FADEOUT_MS = 220;
  const VIEW_ENTER_MS = 380;
  const FAQ_INTERVAL_MS = 4000;

  function detectarSistemaOperativo() {
    try {
      const saved = window.localStorage.getItem(STORAGE_OS_KEY);
      if (saved === "windows" || saved === "mac") return saved;
    } catch (_e) {}
    const plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    return /mac|iphone|ipad/i.test(plat) ? "mac" : "windows";
  }

  // =========================================================================
  // 1. ESTADO GLOBAL
  // =========================================================================
  const appState = {
    programa: "illustrator",
    soActivo: detectarSistemaOperativo(),
    tieneProgramaGuardado: false,
    selectorAbierto: false,
    transicionandoVista: false,
    modoRapido: false,
    consultando: false,
    abortController: null,
    catalogo: [],
    catalogoAlcance: "actual", // "actual" | "todos"
    catalogoSoloRescates: false,
    turnos: [],
    dropdownActivo: null,
    toastTimer: null,
    faqLista: [],
    faqIndice: 0,
    faqTimer: null,
    faqPausado: false,
    ambientScrollTimer: null,
    scrollingActivo: false,
    usuario: null,
    redirigiendoLogin: false,
  };

  function sincronizarPausaAmbiental() {
    const debePausar =
      document.hidden ||
      appState.selectorAbierto ||
      appState.scrollingActivo ||
      (typeof zoomState !== "undefined" && zoomState.abierto);
    document.documentElement.classList.toggle("is-ambient-paused", Boolean(debePausar));
  }

  // =========================================================================
  // 2. REFERENCIAS DOM
  // =========================================================================
  const dom = {
    appFavicon: document.getElementById("app-favicon"),
    appShell: document.getElementById("app-shell"),
    programSelectorScreen: document.getElementById("program-selector-screen"),
    selectorCloseBtn: document.getElementById("selector-close-btn"),
    selectorColumns: Array.from(document.querySelectorAll(".selector-column")),

    brandHomeBtn: document.getElementById("brand-home-btn"),
    newChatBtn: document.getElementById("new-chat-btn"),

    catalogDropdown: document.getElementById("catalog-dropdown"),
    catalogTrigger: document.getElementById("catalog-trigger"),
    catalogMenu: document.getElementById("catalog-menu"),
    catalogCount: document.getElementById("catalog-count"),
    catalogFilterInput: document.getElementById("catalog-filter-input"),
    catalogScopeActive: document.getElementById("catalog-scope-active"),
    catalogScopeAll: document.getElementById("catalog-scope-all"),
    catalogOnlyRescues: document.getElementById("catalog-only-rescues"),
    catalogList: document.getElementById("catalog-list"),
    selectorCountPills: Array.from(document.querySelectorAll("[data-count-program]")),

    statusDropdown: document.getElementById("status-dropdown"),
    statusTrigger: document.getElementById("status-trigger"),
    statusShortLabel: document.getElementById("status-short-label"),
    statusMenu: document.getElementById("status-menu"),
    statusDetailTitle: document.getElementById("status-detail-title"),
    statusDetailSub: document.getElementById("status-detail-sub"),
    fastModeToggle: document.getElementById("fast-mode-toggle"),
    osSwitchBtns: Array.from(document.querySelectorAll(".os-switch-btn")),

    accountDropdown: document.getElementById("account-dropdown"),
    accountTrigger: document.getElementById("account-trigger"),
    accountMenu: document.getElementById("account-menu"),
    accountAvatar: document.getElementById("account-avatar"),
    accountShortName: document.getElementById("account-short-name"),
    accountFullName: document.getElementById("account-full-name"),
    accountUsername: document.getElementById("account-username"),
    accountRolePill: document.getElementById("account-role-pill"),
    accountAdminLink: document.getElementById("account-admin-link"),
    accountLogoutBtn: document.getElementById("account-logout-btn"),

    chatViewport: document.getElementById("chat-viewport"),
    emptyState: document.getElementById("empty-state"),
    emptyTitle: document.getElementById("empty-title"),
    faqRotatorStage: document.getElementById("faq-rotator-stage"),
    chatThread: document.getElementById("chat-thread"),

    chatForm: document.getElementById("chat-form"),
    queryInput: document.getElementById("query-input"),
    composerFeedback: document.getElementById("composer-feedback"),
    stopBtn: document.getElementById("stop-btn"),
    submitBtn: document.getElementById("submit-btn"),

    programDropdown: document.getElementById("program-dropdown"),
    programTrigger: document.getElementById("program-trigger"),
    programBadge: document.getElementById("program-badge"),
    programLabel: document.getElementById("program-label"),
    programMenu: document.getElementById("program-menu"),
    programOptions: Array.from(document.querySelectorAll(".program-option")),

    zoomModal: document.getElementById("media-zoom-modal"),
    zoomModalTitle: document.getElementById("zoom-modal-title"),
    zoomModalStage: document.getElementById("zoom-modal-stage"),
    zoomModalImg: document.getElementById("zoom-modal-img"),
    zoomModalVideo: document.getElementById("zoom-modal-video"),
    zoomInBtn: document.getElementById("zoom-in-btn"),
    zoomOutBtn: document.getElementById("zoom-out-btn"),
    zoomLevelBtn: document.getElementById("zoom-level-btn"),
    zoomResetBtn: document.getElementById("zoom-reset-btn"),
    zoomCloseBtn: document.getElementById("zoom-close-btn"),

    toast: document.getElementById("toast"),
  };

  // =========================================================================
  // 3. UTILIDADES DOM, ANIMACIONES Y FORMATO SEGURO
  // =========================================================================
  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function createEl(tag, opts = {}) {
    const el = document.createElement(tag);
    if (opts.className) el.className = opts.className;
    if (opts.text !== undefined) el.textContent = opts.text;
    if (opts.attrs) {
      for (const [k, v] of Object.entries(opts.attrs)) {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
      }
    }
    return el;
  }

  function createShiroLogo(sizeClass = "shiro-logo-avatar") {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 128 128");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("data-shiro-mood", "happy");
    svg.setAttribute("class", `shiro-logo shiro-logo-interactive ${sizeClass}`);
    svg.innerHTML =
      '<g data-part="head">' +
        '<path d="M 54.5 26.2 C 60.5 22.8 67.5 22.8 73.5 26.2 L 103.8 43.4 C 109.0 46.4 111.8 51.4 111.8 57.5 L 111.8 87.2 C 111.8 93.2 108.8 98.2 103.5 101.2 L 75.0 117.2 C 68.5 120.8 60.5 120.8 54.0 117.1 L 24.5 100.4 C 19.3 97.4 16.4 92.4 16.4 86.4 L 16.4 56.6 C 16.4 50.6 19.4 45.6 24.6 42.6 Z" class="shiro-head-fill shiro-stroke" stroke-width="3.6" stroke-linejoin="round"/>' +
      '</g>' +
      '<g data-part="ear-left">' +
        '<path d="M 35.6 8.5 L 29.0 39.2 L 52.0 44.2 Z" class="shiro-head-fill shiro-stroke" stroke-width="3.5" stroke-linejoin="round"/>' +
        '<path d="M 35.6 8.5 L 52.0 44.2 L 64.9 27.2 Z" class="shiro-ear-shade shiro-stroke" stroke-width="3.5" stroke-linejoin="round"/>' +
      '</g>' +
      '<g data-part="ear-right">' +
        '<path d="M 86.8 24.8 L 69.2 48.1 L 94.3 63.6 Z" class="shiro-head-fill shiro-stroke" stroke-width="3.5" stroke-linejoin="round"/>' +
        '<path d="M 86.8 24.8 L 94.3 63.6 L 105.5 47.6 Z" class="shiro-ear-shade shiro-stroke" stroke-width="3.5" stroke-linejoin="round"/>' +
      '</g>' +
      '<g data-part="face">' +
        '<path data-part="eye-left" d="M 22.5 77.8 Q 30.0 73.0 33.4 86.5" class="shiro-stroke" stroke-width="3.2" stroke-linecap="round"/>' +
        '<path data-part="eye-right" d="M 52.4 96.2 Q 59.9 88.3 67.4 97.3" class="shiro-stroke" stroke-width="3.2" stroke-linecap="round"/>' +
        '<g data-part="nose-mouth">' +
          '<path d="M 39.4 93.2 L 44.8 95.6 L 41.2 97.7 Z" class="shiro-stroke shiro-ink-fill" stroke-width="1.4" stroke-linejoin="round"/>' +
          '<path d="M 41.2 96.9 C 40.2 100.8 36.2 101.0 35.4 95.8 M 41.2 96.9 C 41.5 101.6 45.2 104.0 47.8 101.4" class="shiro-stroke" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</g>' +
        '<g data-part="whiskers-left" class="shiro-stroke" stroke-width="2.8" stroke-linecap="round">' +
          '<path d="M 16.8 79.0 L 20.3 81.6"/>' +
          '<path d="M 16.8 84.9 L 19.7 85.7"/>' +
          '<path d="M 16.8 90.8 L 20.5 89.8"/>' +
        '</g>' +
        '<g data-part="whiskers-right" class="shiro-stroke" stroke-width="2.8" stroke-linecap="round">' +
          '<path d="M 74.6 99.2 L 80.8 96.4"/>' +
          '<path d="M 75.2 103.1 L 82.3 103.1"/>' +
          '<path d="M 74.2 106.8 L 80.0 109.5"/>' +
        '</g>' +
      '</g>';
    return svg;
  }

  function createIcon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");

    const paths = {
      check: [15, '<path d="M5 12.5L9.5 17L19 7.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'],
      arrow: [14, '<path d="M5 12H19M13 6L19 12L13 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'],
      back: [14, '<path d="M19 12H5M11 6L5 12L11 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'],
      chevron: [13, '<path d="M6 9L12 15L18 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'],
      film: [22, '<rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" stroke-width="1.5"/><polygon points="10.5,9.5 14.8,12 10.5,14.5" fill="currentColor"/>'],
      help: [14, '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/><path d="M9.6 9.4A2.5 2.5 0 0 1 14.4 10.2C14.4 11.7 12.6 12.2 12 13.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="16.4" r="1" fill="currentColor"/>'],
      kbd: [14, '<rect x="3" y="6" width="18" height="12" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M7 10H9M11 10H13M15 10H17M8 14H16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
      route: [14, '<circle cx="6" cy="6" r="2.2" stroke="currentColor" stroke-width="1.7"/><circle cx="18" cy="18" r="2.2" stroke="currentColor" stroke-width="1.7"/><path d="M8.2 6H14A3 3 0 0 1 17 9V10A3 3 0 0 1 14 13H10A3 3 0 0 0 7 16V16.5A1.5 1.5 0 0 0 8.5 18H15.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
    };

    const [size, markup] = paths[name] || [14, ""];
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.innerHTML = markup;
    return svg;
  }

  /** Renderiza texto con negritas (**...**) y saltos de línea sin innerHTML inseguro. */
  function renderFormattedProse(container, rawText, showCursor = false) {
    container.textContent = "";
    const text = String(rawText || "");
    if (!text && !showCursor) return;

    const bloques = text.split(/\n{2,}/);
    bloques.forEach((bloque, idxBloque) => {
      const p = document.createElement("p");
      const lineas = bloque.split("\n");
      lineas.forEach((linea, idxLinea) => {
        if (idxLinea > 0) p.appendChild(document.createElement("br"));
        const partes = linea.split(/(\*\*[^*]+\*\*)/g);
        partes.forEach((parte) => {
          if (parte.startsWith("**") && parte.endsWith("**") && parte.length > 4) {
            const strong = document.createElement("strong");
            strong.textContent = parte.slice(2, -2);
            p.appendChild(strong);
          } else if (parte) {
            p.appendChild(document.createTextNode(parte));
          }
        });
      });

      if (showCursor && idxBloque === bloques.length - 1) {
        p.appendChild(createEl("span", { className: "stream-cursor", attrs: { "aria-hidden": "true" } }));
      }
      container.appendChild(p);
    });
  }

  /** Fade-out suave antes de ocultar un elemento. */
  function fadeOutAndHide(el, callback) {
    if (!el || el.hidden) {
      if (callback) callback();
      return;
    }
    if (prefersReducedMotion()) {
      el.hidden = true;
      el.classList.remove("is-fading-out");
      if (callback) callback();
      return;
    }
    el.classList.add("is-fading-out");
    window.setTimeout(() => {
      el.hidden = true;
      el.classList.remove("is-fading-out");
      if (callback) callback();
    }, 160);
  }

  /** Fade-out -> swap -> fade-in para transiciones limpias entre pasos de una guía. */
  function swapWithFade(container, renderFn) {
    if (!container) return;
    if (prefersReducedMotion()) {
      renderFn();
      return;
    }
    container.classList.add("is-swapping");
    window.setTimeout(() => {
      renderFn();
      requestAnimationFrame(() => {
        container.classList.remove("is-swapping");
      });
    }, 125);
  }

  function showToast(mensaje) {
    window.clearTimeout(appState.toastTimer);
    dom.toast.textContent = mensaje;
    dom.toast.hidden = false;
    dom.toast.classList.remove("is-fading-out");
    appState.toastTimer = window.setTimeout(() => {
      fadeOutAndHide(dom.toast);
    }, 2600);
  }

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      dom.chatViewport.scrollTo({
        top: dom.chatViewport.scrollHeight,
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
    });
  }

  // =========================================================================
  // 4. GESTOR DE MENÚS DESPLEGABLES (Ahorro de espacio + accesibilidad)
  // =========================================================================
  function cerrarDropdowns() {
    if (!appState.dropdownActivo) return;
    const { trigger, menu } = appState.dropdownActivo;
    trigger.setAttribute("aria-expanded", "false");
    menu.classList.remove("is-open");
    window.setTimeout(() => {
      if (!menu.classList.contains("is-open")) {
        menu.hidden = true;
      }
    }, prefersReducedMotion() ? 0 : 150);
    appState.dropdownActivo = null;
  }

  function toggleDropdown(trigger, menu, onOpen) {
    const yaAbierto = appState.dropdownActivo && appState.dropdownActivo.menu === menu;
    cerrarDropdowns();
    if (yaAbierto) return;

    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => {
      menu.classList.add("is-open");
    });
    appState.dropdownActivo = { trigger, menu };
    if (onOpen) onOpen();
  }

  function leerProgramaGuardado() {
    try {
      const guardado = window.localStorage.getItem(STORAGE_PROGRAM_KEY);
      if (guardado && VALID_PROGRAMS.has(guardado)) {
        return guardado;
      }
    } catch (_err) {
      // Ignorar si localStorage no está disponible
    }
    return null;
  }

  function guardarPrograma(programa) {
    try {
      window.localStorage.setItem(STORAGE_PROGRAM_KEY, programa);
    } catch (_err) {
      // Ignorar si localStorage no está disponible
    }
  }

  function actualizarIndicadoresSelector() {
    if (dom.selectorCloseBtn) {
      dom.selectorCloseBtn.hidden = !appState.tieneProgramaGuardado;
    }
    dom.selectorColumns.forEach((col) => {
      const esActual =
        appState.tieneProgramaGuardado && col.dataset.selectProgram === appState.programa;
      const pill = col.querySelector(".selector-current-pill");
      if (pill) pill.hidden = !esActual;
      col.setAttribute("aria-pressed", String(esActual));
    });
  }

  function animarEntradaElemento(el, className = "is-view-entering", duracionMs = 720) {
    if (!el || prefersReducedMotion()) return;
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
    window.setTimeout(() => {
      el.classList.remove(className);
    }, duracionMs);
  }

  // =========================================================================
  // 4B. CARRUSEL 3D VERTICAL DE PREGUNTAS FRECUENTES (CADA 4 SEGUNDOS)
  // =========================================================================
  function barajarLista(lista) {
    const copia = lista.slice();
    for (let i = copia.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    return copia;
  }

  function formatearPreguntaVisible(texto) {
    const limpio = String(texto || "").trim();
    if (!limpio) return "";
    return limpio.charAt(0).toUpperCase() + limpio.slice(1);
  }

  function construirListaFaq(programa) {
    const unicas = new Set();
    appState.catalogo.forEach((item) => {
      if (programa !== "todos" && item.programa !== programa) return;
      const faqs = Array.isArray(item.preguntas_frecuentes) ? item.preguntas_frecuentes : [];
      faqs.forEach((q) => {
        const limpia = String(q || "").trim();
        if (limpia.length >= 10 && limpia.length <= 82) {
          unicas.add(limpia);
        }
      });
    });

    if (unicas.size > 0) {
      return barajarLista(Array.from(unicas));
    }

    const respaldo =
      FALLBACK_FAQS_BY_PROGRAM[programa] || [
        ...FALLBACK_FAQS_BY_PROGRAM.illustrator,
        ...FALLBACK_FAQS_BY_PROGRAM.photoshop,
        ...FALLBACK_FAQS_BY_PROGRAM.indesign,
      ];
    return barajarLista(respaldo);
  }

  function crearBotonFaq(preguntaRaw, claseAnimacion) {
    const btn = createEl("button", {
      className: `faq-cube-pill ${claseAnimacion}`.trim(),
      text: formatearPreguntaVisible(preguntaRaw),
      attrs: {
        type: "button",
        "data-query": preguntaRaw,
      },
    });
    btn.addEventListener("click", () => {
      enviarConsulta(preguntaRaw);
    });
    btn.addEventListener("mouseenter", () => {
      appState.faqPausado = true;
    });
    btn.addEventListener("mouseleave", () => {
      appState.faqPausado = false;
    });
    btn.addEventListener("focus", () => {
      appState.faqPausado = true;
    });
    btn.addEventListener("blur", () => {
      appState.faqPausado = false;
    });
    return btn;
  }

  function detenerRotadorFaq() {
    if (appState.faqTimer) {
      window.clearInterval(appState.faqTimer);
      appState.faqTimer = null;
    }
  }

  function rotarSiguienteFaq() {
    if (!dom.faqRotatorStage || appState.faqLista.length < 2) return;
    if (appState.faqPausado || appState.selectorAbierto || dom.emptyState.hidden || document.hidden) {
      return;
    }

    appState.faqIndice = (appState.faqIndice + 1) % appState.faqLista.length;
    const siguientePregunta = appState.faqLista[appState.faqIndice];
    const actualBtn = dom.faqRotatorStage.querySelector(".faq-cube-pill:not(.is-cube-out)");

    if (prefersReducedMotion() || !actualBtn) {
      dom.faqRotatorStage.textContent = "";
      dom.faqRotatorStage.appendChild(crearBotonFaq(siguientePregunta, "is-cube-initial"));
      return;
    }

    actualBtn.classList.remove("is-cube-initial", "is-cube-in");
    actualBtn.classList.add("is-cube-out");
    actualBtn.setAttribute("aria-hidden", "true");
    actualBtn.tabIndex = -1;

    const nuevoBtn = crearBotonFaq(siguientePregunta, "is-cube-in");
    dom.faqRotatorStage.appendChild(nuevoBtn);

    window.setTimeout(() => {
      if (actualBtn.parentNode) actualBtn.parentNode.removeChild(actualBtn);
    }, 660);
  }

  function iniciarRotadorFaq({ reiniciarLista = false } = {}) {
    if (!dom.faqRotatorStage) return;
    detenerRotadorFaq();

    if (reiniciarLista || appState.faqLista.length === 0) {
      appState.faqLista = construirListaFaq(appState.programa);
      appState.faqIndice = 0;
    }

    if (appState.faqLista.length === 0) {
      dom.faqRotatorStage.textContent = "";
      return;
    }

    dom.faqRotatorStage.textContent = "";
    dom.faqRotatorStage.appendChild(
      crearBotonFaq(appState.faqLista[appState.faqIndice], "is-cube-initial")
    );

    if (appState.faqLista.length > 1) {
      appState.faqTimer = window.setInterval(rotarSiguienteFaq, FAQ_INTERVAL_MS);
    }
  }

  function abrirPanelSeleccion({ animar = true } = {}) {
    if (!dom.programSelectorScreen || appState.transicionandoVista) return;
    cerrarDropdowns();
    detenerRotadorFaq();

    const mostrarSelector = () => {
      appState.selectorAbierto = true;
      actualizarIndicadoresSelector();
      dom.programSelectorScreen.classList.remove("is-view-leaving");
      dom.programSelectorScreen.hidden = false;
      document.documentElement.setAttribute("data-selector-open", "true");

      if (dom.appShell) {
        dom.appShell.classList.remove("is-view-leaving", "is-view-entering");
      }

      animarEntradaElemento(dom.programSelectorScreen, "is-view-entering", VIEW_ENTER_MS);
      appState.transicionandoVista = false;
      sincronizarPausaAmbiental();

      window.setTimeout(() => {
        if (appState.selectorAbierto && dom.programSelectorScreen) {
          dom.programSelectorScreen.focus({ preventScroll: true });
        }
      }, 60);
    };

    if (!animar || prefersReducedMotion() || !dom.appShell) {
      mostrarSelector();
      return;
    }

    // Fade-out completo de 1 segundo de la vista de conversación antes de mostrar el selector
    appState.transicionandoVista = true;
    dom.appShell.classList.remove("is-view-entering");
    dom.appShell.classList.add("is-view-leaving");

    window.setTimeout(() => {
      mostrarSelector();
    }, VIEW_FADEOUT_MS);
  }

  function cerrarPanelSeleccion({
    enfocarComposer = true,
    nuevoPrograma = null,
    nuevoBadge = null,
  } = {}) {
    if (!dom.programSelectorScreen || appState.transicionandoVista) return;
    if (!nuevoPrograma && !appState.tieneProgramaGuardado) return;

    const finalizarEntradaChat = () => {
      if (nuevoPrograma) {
        seleccionarPrograma(nuevoPrograma, nuevoBadge, {
          persistir: true,
          enfocarInput: false,
        });
      }

      appState.selectorAbierto = false;
      dom.programSelectorScreen.hidden = true;
      dom.programSelectorScreen.classList.remove("is-view-leaving", "is-view-entering");
      document.documentElement.removeAttribute("data-selector-open");

      if (dom.appShell) {
        dom.appShell.classList.remove("is-view-leaving");
        animarEntradaElemento(dom.appShell, "is-view-entering", VIEW_ENTER_MS);
      }

      if (!dom.emptyState.hidden) {
        const emptyInner = dom.emptyState.querySelector(".empty-inner");
        animarEntradaElemento(emptyInner, "fade-in", 420);
        iniciarRotadorFaq({ reiniciarLista: Boolean(nuevoPrograma) });
      }

      appState.transicionandoVista = false;
      sincronizarPausaAmbiental();
      if (enfocarComposer) {
        window.setTimeout(() => dom.queryInput.focus(), 80);
      }
    };

    if (prefersReducedMotion()) {
      finalizarEntradaChat();
      return;
    }

    // Fade-out completo de 1 segundo del selector antes de revelar la conversación
    appState.transicionandoVista = true;
    dom.programSelectorScreen.classList.remove("is-view-entering");
    dom.programSelectorScreen.classList.add("is-view-leaving");

    window.setTimeout(() => {
      finalizarEntradaChat();
    }, VIEW_FADEOUT_MS);
  }

  function actualizarFaviconYTitle(programa) {
    const tema = PROGRAM_FAVICON_THEME[programa] || PROGRAM_FAVICON_THEME.neutral;
    if (dom.appFavicon) {
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">` +
          `<path d="M 54.5 26.2 C 60.5 22.8 67.5 22.8 73.5 26.2 L 103.8 43.4 C 109.0 46.4 111.8 51.4 111.8 57.5 L 111.8 87.2 C 111.8 93.2 108.8 98.2 103.5 101.2 L 75.0 117.2 C 68.5 120.8 60.5 120.8 54.0 117.1 L 24.5 100.4 C 19.3 97.4 16.4 92.4 16.4 86.4 L 16.4 56.6 C 16.4 50.6 19.4 45.6 24.6 42.6 Z" fill="#FFFFFF" stroke="${tema.stroke}" stroke-width="4.4" stroke-linejoin="round"/>` +
          `<path d="M 35.6 8.5 L 29.0 39.2 L 52.0 44.2 Z" fill="#FFFFFF" stroke="${tema.stroke}" stroke-width="4.2" stroke-linejoin="round"/>` +
          `<path d="M 35.6 8.5 L 52.0 44.2 L 64.9 27.2 Z" fill="${tema.earShade}" stroke="${tema.stroke}" stroke-width="4.2" stroke-linejoin="round"/>` +
          `<path d="M 86.8 24.8 L 69.2 48.1 L 94.3 63.6 Z" fill="#FFFFFF" stroke="${tema.stroke}" stroke-width="4.2" stroke-linejoin="round"/>` +
          `<path d="M 86.8 24.8 L 94.3 63.6 L 105.5 47.6 Z" fill="${tema.earShade}" stroke="${tema.stroke}" stroke-width="4.2" stroke-linejoin="round"/>` +
          `<path d="M 22.5 77.8 Q 30.0 73.0 33.4 86.5" stroke="${tema.stroke}" stroke-width="3.8" stroke-linecap="round"/>` +
          `<path d="M 52.4 96.2 Q 59.9 88.3 67.4 97.3" stroke="${tema.stroke}" stroke-width="3.8" stroke-linecap="round"/>` +
          `<path d="M 39.4 93.2 L 44.8 95.6 L 41.2 97.7 Z" fill="${tema.stroke}" stroke="${tema.stroke}" stroke-width="1.6" stroke-linejoin="round"/>` +
          `<path d="M 41.2 96.9 C 40.2 100.8 36.2 101.0 35.4 95.8 M 41.2 96.9 C 41.5 101.6 45.2 104.0 47.8 101.4" stroke="${tema.stroke}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>` +
          `<g stroke="${tema.stroke}" stroke-width="3.2" stroke-linecap="round">` +
            `<path d="M 16.8 79.0 L 20.3 81.6"/><path d="M 16.8 84.9 L 19.7 85.7"/><path d="M 16.8 90.8 L 20.5 89.8"/>` +
            `<path d="M 74.6 99.2 L 80.8 96.4"/><path d="M 75.2 103.1 L 82.3 103.1"/><path d="M 74.2 106.8 L 80.0 109.5"/>` +
          `</g>` +
        `</svg>`;
      dom.appFavicon.setAttribute("href", `data:image/svg+xml,${encodeURIComponent(svg)}`);
    }

    if (programa && programa !== "todos" && PROGRAM_NAMES[programa]) {
      document.title = `Shiro-ls · ${PROGRAM_NAMES[programa]}`;
    } else {
      document.title = "Shiro-ls";
    }
  }

  function seleccionarPrograma(
    programa,
    badgeText,
    { persistir = true, enfocarInput = true } = {}
  ) {
    const programaValido = VALID_PROGRAMS.has(programa) ? programa : "illustrator";
    appState.programa = programaValido;

    document.documentElement.setAttribute("data-program", programaValido);
    actualizarFaviconYTitle(programaValido);

    dom.programLabel.textContent = PROGRAM_NAMES[programaValido] || programaValido;
    dom.programBadge.textContent = badgeText || PROGRAM_BADGES[programaValido] || "Ai";
    dom.programBadge.className = `program-badge ${BADGE_CLASSES[programaValido] || "badge-all"}`;

    if (dom.emptyTitle) {
      dom.emptyTitle.textContent =
        PROGRAM_EMPTY_TITLES[programaValido] || "¿Qué necesitas hacer en Adobe?";
    }

    dom.programOptions.forEach((opt) => {
      const activo = opt.dataset.programa === programaValido;
      opt.classList.toggle("is-selected", activo);
      opt.setAttribute("aria-selected", String(activo));
    });

    if (persistir) {
      appState.tieneProgramaGuardado = true;
      guardarPrograma(programaValido);
    }

    actualizarIndicadoresSelector();
    actualizarPillsCatalogo();
    renderCatalogoDropdown(dom.catalogFilterInput ? dom.catalogFilterInput.value : "");
    cerrarDropdowns();
    if (!appState.selectorAbierto && !dom.emptyState.hidden) {
      iniciarRotadorFaq({ reiniciarLista: true });
    }
    if (enfocarInput && !appState.selectorAbierto) {
      dom.queryInput.focus();
    }
  }

  // =========================================================================
  // 5. COMUNICACIÓN CON LA API (/auth/me, /salud, /guias, /preguntar/stream)
  // =========================================================================
  const ROLE_LABELS = {
    admin: "Admin",
    docente: "Docente",
    alumno: "Estudiante",
  };

  function redirigirALogin() {
    if (appState.redirigiendoLogin) return;
    appState.redirigiendoLogin = true;
    const rutaActual = `${window.location.pathname || "/"}${window.location.search || ""}`;
    const destino = rutaActual && rutaActual !== "/" ? `/login?next=${encodeURIComponent(rutaActual)}` : "/login";
    window.location.replace(destino);
  }

  async function apiFetch(url, options = {}) {
    const resp = await fetch(url, {
      credentials: "same-origin",
      ...options,
    });
    if (resp.status === 401) {
      mostrarToast("Tu sesión expiró. Redirigiendo al acceso...");
      window.setTimeout(redirigirALogin, 250);
    }
    return resp;
  }

  function renderUsuarioActual(usuario) {
    if (!usuario || !dom.accountDropdown) return;
    appState.usuario = usuario;
    const nombreCompleto = String(usuario.nombre_completo || usuario.username || "Usuario").trim();
    const primerNombre = nombreCompleto.split(/\s+/)[0] || nombreCompleto;
    const inicial = primerNombre.charAt(0).toUpperCase() || "U";
    const rol = String(usuario.rol_shiro || "alumno").toLowerCase();

    dom.accountAvatar.textContent = inicial;
    dom.accountShortName.textContent = primerNombre;
    dom.accountFullName.textContent = nombreCompleto;
    dom.accountUsername.textContent = `@${usuario.username || "moodle"}`;
    dom.accountRolePill.textContent = ROLE_LABELS[rol] || "Estudiante";
    dom.accountRolePill.dataset.role = rol;
    if (dom.accountAdminLink) {
      dom.accountAdminLink.hidden = !Boolean(usuario.puede_admin);
    }
    dom.accountDropdown.hidden = false;
  }

  async function cargarUsuarioActual() {
    try {
      const resp = await apiFetch("/auth/me", { cache: "no-store" });
      if (!resp.ok) return;
      const data = await resp.json().catch(() => null);
      if (data && data.usuario) {
        renderUsuarioActual(data.usuario);
      }
    } catch (_err) {
      // Si el servidor no responde temporalmente, /salud informará el estado
    }
  }

  async function cerrarSesionUsuario() {
    cerrarDropdowns();
    try {
      await fetch("/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch (_err) {
      // Aun sin red, redirigimos a /login para limpiar la vista
    }
    window.location.replace("/login");
  }

  async function verificarSaludServidor() {
    dom.statusTrigger.className = "status-trigger status-checking";
    dom.statusShortLabel.textContent = "Conectando";

    try {
      const resp = await apiFetch("/salud", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      const guias = Number(data.guias_indexadas || 0);
      const iaOk = Boolean(data.modelo_chat_disponible);
      const embOk = Boolean(data.embeddings_disponible);

      if (embOk && iaOk) {
        dom.statusTrigger.className = "status-trigger status-ok";
        dom.statusShortLabel.textContent = "En línea";
        dom.statusDetailTitle.textContent = `Activo · ${guias} guías listas`;
        dom.statusDetailSub.textContent = `IA local: ${data.modelo_chat || "qwen2.5:3b"}`;
      } else if (embOk) {
        dom.statusTrigger.className = "status-trigger status-warn";
        dom.statusShortLabel.textContent = "Modo rápido";
        dom.statusDetailTitle.textContent = `${guias} guías (sin modelo de chat)`;
        dom.statusDetailSub.textContent = "Las guías interactivas funcionan al instante.";
      } else {
        dom.statusTrigger.className = "status-trigger status-warn";
        dom.statusShortLabel.textContent = "Limitado";
        dom.statusDetailTitle.textContent = "Ollama no detectado";
        dom.statusDetailSub.textContent = "Enciende Ollama o avisa al profesor.";
      }
    } catch (_err) {
      dom.statusTrigger.className = "status-trigger status-offline";
      dom.statusShortLabel.textContent = "Sin conexión";
      dom.statusDetailTitle.textContent = "Servidor no disponible";
      dom.statusDetailSub.textContent = "Verifica que servidor_tutor.py esté activo.";
    }
  }

  function actualizarConteosSelectorProgramas() {
    const conteo = { illustrator: 0, photoshop: 0, indesign: 0 };
    appState.catalogo.forEach((item) => {
      if (Object.prototype.hasOwnProperty.call(conteo, item.programa)) {
        conteo[item.programa] += 1;
      }
    });
    dom.selectorCountPills.forEach((pill) => {
      const prog = pill.dataset.countProgram;
      const n = conteo[prog] || 0;
      pill.hidden = false;
      pill.classList.toggle("is-soon", n === 0);
      pill.textContent = n > 0 ? `${n} guías` : "Próximamente";
    });
  }

  function actualizarPillsCatalogo() {
    const usarTodos = appState.catalogoAlcance === "todos" || appState.programa === "todos";
    if (dom.catalogScopeActive) {
      dom.catalogScopeActive.textContent =
        appState.programa === "todos" ? "Programa actual" : PROGRAM_NAMES[appState.programa] || "Actual";
      dom.catalogScopeActive.classList.toggle("is-active", !usarTodos);
      dom.catalogScopeActive.setAttribute("aria-pressed", String(!usarTodos));
    }
    if (dom.catalogScopeAll) {
      dom.catalogScopeAll.classList.toggle("is-active", usarTodos);
      dom.catalogScopeAll.setAttribute("aria-pressed", String(usarTodos));
    }
    if (dom.catalogOnlyRescues) {
      dom.catalogOnlyRescues.classList.toggle("is-active", appState.catalogoSoloRescates);
      dom.catalogOnlyRescues.setAttribute("aria-pressed", String(appState.catalogoSoloRescates));
    }
  }

  function actualizarUIOS() {
    dom.osSwitchBtns.forEach((btn) => {
      const activo = btn.dataset.os === appState.soActivo;
      btn.classList.toggle("is-active", activo);
      btn.setAttribute("aria-pressed", String(activo));
    });
    renderCatalogoDropdown(dom.catalogFilterInput ? dom.catalogFilterInput.value : "");
  }

  async function cargarCatalogoGuias() {
    try {
      const resp = await apiFetch("/guias?programa=todos", { cache: "no-store" });
      if (!resp.ok) return;
      const data = await resp.json();
      appState.catalogo = Array.isArray(data.guias) ? data.guias : [];
      actualizarConteosSelectorProgramas();
      actualizarPillsCatalogo();
      renderCatalogoDropdown(dom.catalogFilterInput.value);
      if (!appState.selectorAbierto && !dom.emptyState.hidden) {
        iniciarRotadorFaq({ reiniciarLista: true });
      }
    } catch (_err) {
      dom.catalogList.textContent = "";
      dom.catalogList.appendChild(
        createEl("div", { className: "catalog-empty", text: "No se pudo cargar el catálogo." })
      );
    }
  }

  function renderCatalogoDropdown(filtroTexto = "") {
    dom.catalogList.textContent = "";
    const q = filtroTexto.trim().toLowerCase();
    const filtrarPorProgramaActivo =
      appState.catalogoAlcance === "actual" && appState.programa !== "todos";

    const filtradas = appState.catalogo.filter((item) => {
      if (filtrarPorProgramaActivo && item.programa !== appState.programa) return false;
      if (appState.catalogoSoloRescates && !item.es_rescate) return false;
      if (!q) return true;
      return (
        item.titulo.toLowerCase().includes(q) ||
        item.categoria.toLowerCase().includes(q) ||
        item.programa.toLowerCase().includes(q)
      );
    });

    if (dom.catalogCount) {
      dom.catalogCount.textContent = String(filtradas.length);
    }

    if (filtradas.length === 0) {
      dom.catalogList.appendChild(
        createEl("div", { className: "catalog-empty", text: "Sin coincidencias en el catálogo." })
      );
      return;
    }

    // Agrupar por categoría
    const grupos = new Map();
    filtradas.forEach((item) => {
      const cat = item.categoria || "General";
      if (!grupos.has(cat)) grupos.set(cat, []);
      grupos.get(cat).push(item);
    });

    const mostrarBadgePrograma = !filtrarPorProgramaActivo;

    grupos.forEach((items, categoria) => {
      dom.catalogList.appendChild(
        createEl("div", { className: "catalog-group-label", text: categoria })
      );
      items.forEach((item) => {
        const btn = createEl("button", {
          className: "catalog-item-btn",
          attrs: { type: "button", role: "menuitem" },
        });
        if (mostrarBadgePrograma && PROGRAM_BADGES[item.programa]) {
          btn.appendChild(
            createEl("span", {
              className: "catalog-item-prog",
              text: PROGRAM_BADGES[item.programa],
            })
          );
        }
        btn.appendChild(createEl("span", { className: "catalog-item-title", text: item.titulo }));

        if (item.es_rescate) {
          btn.appendChild(createEl("span", { className: "catalog-item-rescue", text: "Rescate" }));
        }

        const atajoSO = appState.soActivo === "mac" ? (item.atajo_mac || item.atajo_win) : item.atajo_win;
        if (atajoSO && !atajoSO.toLowerCase().includes("sin atajo")) {
          const corto = atajoSO.split("/")[0].split("(")[0].trim();
          if (corto && corto.length <= 14) {
            btn.appendChild(createEl("span", { className: "catalog-item-kbd", text: corto }));
          }
        }

        btn.addEventListener("click", () => {
          cerrarDropdowns();
          abrirGuiaDirectaComoTurno(item.id, item.titulo);
        });
        dom.catalogList.appendChild(btn);
      });
    });
  }

  // =========================================================================
  // 6. FLUJO CONVERSACIONAL CON STREAMING SSE Y FADE IN-OUT
  // =========================================================================
  function activarVistaHilo() {
    detenerRotadorFaq();
    if (!dom.emptyState.hidden) {
      fadeOutAndHide(dom.emptyState, () => {
        dom.chatThread.hidden = false;
        scrollChatToBottom();
      });
    } else {
      dom.chatThread.hidden = false;
    }
    if (dom.newChatBtn.hidden) {
      dom.newChatBtn.hidden = false;
      dom.newChatBtn.classList.add("fade-in-soft");
    }
  }

  function crearEstadoGuia(guia, ramaSugerida = null) {
    return {
      guia,
      ramaSugerida,
      idxBloque: 0,
      ramaActiva: null,
      idxSubpaso: 0,
      completado: !Array.isArray(guia.pasos) || guia.pasos.length === 0,
      historial: [],
      vista: "pasos", // "pasos" | "ruta_completa"
      atajosAbiertos: false,
      rescateAbierto: false,
      rescateError: "",
      cargandoRescate: false,
      dudaPasoAbierta: false,
      dudaPasoRespuesta: "",
      dudaPasoCargando: false,
      pilaRetorno: [],
    };
  }

  function crearNodoTurno(textoUsuario, programa) {
    const turnEl = createEl("article", { className: "turn" });

    // Burbuja del estudiante
    const userRow = createEl("div", { className: "user-row" });
    const bubble = createEl("div", { className: "user-bubble" });
    bubble.appendChild(document.createTextNode(textoUsuario));
    if (programa && programa !== "illustrator") {
      bubble.appendChild(
        createEl("span", {
          className: "user-program-tag",
          text: PROGRAM_NAMES[programa] || programa,
        })
      );
    }
    userRow.appendChild(bubble);

    // Respuesta del asistente
    const aiRow = createEl("div", { className: "assistant-row" });
    const avatar = createEl("div", { className: "assistant-avatar" });
    avatar.appendChild(createShiroLogo("shiro-logo-avatar"));

    const content = createEl("div", { className: "assistant-content" });

    // Indicador pensando (fade in-out)
    const thinking = createEl("div", { className: "thinking-indicator" });
    const dots = createEl("span", { className: "thinking-dots", attrs: { "aria-hidden": "true" } });
    dots.append(createEl("span"), createEl("span"), createEl("span"));
    const thinkingText = createEl("span", { text: "Buscando la guía exacta..." });
    thinking.append(dots, thinkingText);

    const prose = createEl("div", { className: "assistant-prose", attrs: { hidden: "" } });
    const guideSlot = createEl("div", { className: "guide-slot" });
    const altSlot = createEl("div", { className: "alt-slot" });

    content.append(thinking, guideSlot, prose, altSlot);
    aiRow.append(avatar, content);
    turnEl.append(userRow, aiRow);

    dom.chatThread.appendChild(turnEl);
    scrollChatToBottom();

    return { turnEl, thinking, thinkingText, prose, guideSlot, altSlot };
  }

  async function enviarConsulta(textoCrudo) {
    const pregunta = textoCrudo.trim();
    ocultarFeedbackComposer();

    if (pregunta.length < 2) {
      mostrarFeedbackComposer("Escribe al menos 2 caracteres.");
      dom.queryInput.focus();
      return;
    }
    if (appState.consultando) return;

    appState.consultando = true;
    appState.abortController = new AbortController();
    actualizarEstadoBotonEnviar();
    dom.queryInput.value = "";
    autoajustarTextarea();

    activarVistaHilo();
    const refs = crearNodoTurno(pregunta, appState.programa);

    let textoAcumulado = "";
    let thinkingOculto = false;
    let encontroGuia = false;

    const ocultarThinking = () => {
      if (thinkingOculto) return;
      thinkingOculto = true;
      fadeOutAndHide(refs.thinking);
    };

    try {
      const resp = await apiFetch("/preguntar/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: appState.abortController.signal,
        body: JSON.stringify({
          pregunta,
          programa: appState.programa,
          usar_ia: !appState.modoRapido,
        }),
      });

      if (!resp.ok || !resp.body) {
        const errData = await resp.json().catch(() => null);
        throw new Error((errData && errData.detail) || `Error del servidor (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      const procesarBloqueSSE = (bloque) => {
        let eventName = "message";
        const dataLines = [];

        bloque.split(/\r?\n/).forEach((linea) => {
          if (linea.startsWith("event:")) {
            eventName = linea.slice(6).trim();
          } else if (linea.startsWith("data:")) {
            dataLines.push(linea.slice(5).trim());
          }
        });

        if (dataLines.length === 0) return;
        let payload;
        try {
          payload = JSON.parse(dataLines.join("\n"));
        } catch (_e) {
          return;
        }

        if (eventName === "meta") {
          encontroGuia = Boolean(payload.encontrado);

          if (encontroGuia && !payload.desde_cache && !appState.modoRapido) {
            refs.thinkingText.textContent = "Redactando orientación...";
          } else {
            ocultarThinking();
          }

          if (encontroGuia && payload.guia) {
            refs.turnEl.classList.add("has-guide");
            const gState = crearEstadoGuia(payload.guia, payload.rama_sugerida || null);
            renderGuideWidget(refs.guideSlot, gState);
          }

          const alts = Array.isArray(payload.alternativas) ? payload.alternativas : [];
          if (alts.length > 0) {
            renderAlternativasWidget(
              refs.altSlot,
              alts,
              payload.guia ? payload.guia.id : null,
              !encontroGuia
            );
          }

          if (!encontroGuia && payload.sugerencia_programa && payload.sugerencia_programa.id) {
            const sug = payload.sugerencia_programa;
            const nombreProg = PROGRAM_NAMES[sug.programa] || sug.programa;
            const banner = createEl("div", { className: "program-suggestion-banner" });
            const msg = createEl("span");
            msg.append(
              document.createTextNode("Esta herramienta suele estar en "),
              createEl("strong", { text: nombreProg }),
              document.createTextNode(`: ${sug.titulo}`)
            );
            const goBtn = createEl("button", {
              className: "btn btn-primary btn-sm",
              text: `Ver en ${nombreProg}`,
              attrs: { type: "button" },
            });
            goBtn.addEventListener("click", () => {
              seleccionarPrograma(sug.programa, PROGRAM_BADGES[sug.programa] || "Ai");
              abrirGuiaDirectaComoTurno(sug.id, sug.titulo);
            });
            banner.append(msg, goBtn);
            refs.altSlot.prepend(banner);
          }
          scrollChatToBottom();
        } else if (eventName === "token") {
          if (!thinkingOculto) {
            thinkingOculto = true;
            refs.thinking.hidden = true;
          }
          textoAcumulado += payload.texto || "";
          refs.prose.hidden = false;
          refs.prose.classList.toggle("is-not-found", !encontroGuia);
          refs.prose.classList.toggle("is-guide-caption", encontroGuia);
          renderFormattedProse(refs.prose, textoAcumulado, true);
        } else if (eventName === "done") {
          if (!thinkingOculto) {
            thinkingOculto = true;
            refs.thinking.hidden = true;
          }
          const finalTxt = payload.mensaje_ia || textoAcumulado;
          refs.prose.hidden = false;
          refs.prose.classList.toggle("is-not-found", !encontroGuia);
          refs.prose.classList.toggle("is-guide-caption", encontroGuia);
          renderFormattedProse(refs.prose, finalTxt, false);
          scrollChatToBottom();
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const bloques = buffer.split(/\r?\n\r?\n/);
        buffer = bloques.pop() || "";
        bloques.forEach((b) => {
          if (b.trim()) procesarBloqueSSE(b);
        });
      }

      if (buffer.trim()) {
        procesarBloqueSSE(buffer);
      }
    } catch (err) {
      ocultarThinking();
      if (err && err.name === "AbortError") {
        if (textoAcumulado) {
          renderFormattedProse(refs.prose, textoAcumulado, false);
        }
        showToast("Respuesta detenida");
      } else {
        refs.prose.hidden = false;
        refs.prose.classList.add("is-error");
        refs.prose.textContent =
          err.message || "No se pudo conectar con el servidor. Verifica que esté encendido.";
      }
    } finally {
      appState.consultando = false;
      appState.abortController = null;
      actualizarEstadoBotonEnviar();
      dom.queryInput.focus();
    }
  }

  async function abrirGuiaDirectaComoTurno(guiaId, tituloVisible) {
    if (appState.consultando) return;
    activarVistaHilo();
    const refs = crearNodoTurno(tituloVisible || guiaId, appState.programa);

    try {
      const resp = await apiFetch(`/guia/${encodeURIComponent(guiaId)}`);
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data || !data.guia) {
        throw new Error((data && data.detail) || "No se pudo abrir la guía.");
      }

      fadeOutAndHide(refs.thinking);
      refs.turnEl.classList.add("has-guide");
      const gState = crearEstadoGuia(data.guia, null);
      renderGuideWidget(refs.guideSlot, gState);
      scrollChatToBottom();
    } catch (err) {
      fadeOutAndHide(refs.thinking);
      refs.prose.hidden = false;
      refs.prose.classList.add("is-error");
      refs.prose.textContent = err.message || "No se pudo abrir la guía solicitada.";
    }
  }

  function reiniciarConversacion() {
    if (dom.chatThread.hidden) return;
    fadeOutAndHide(dom.chatThread, () => {
      dom.chatThread.textContent = "";
      dom.emptyState.hidden = false;
      dom.emptyState.classList.remove("is-fading-out");
      animarEntradaElemento(dom.emptyState, "fade-in", 620);
      iniciarRotadorFaq({ reiniciarLista: false });
    });
    fadeOutAndHide(dom.newChatBtn);
    dom.queryInput.focus();
  }

  // =========================================================================
  // 7. VISOR INTERACTIVO DE GUÍA (Media-first con prioridad al GIF)
  // =========================================================================
  function obtenerIndicadorPasos(gState) {
    const pasos = (gState.guia && gState.guia.pasos) || [];
    if (gState.vista === "ruta_completa") {
      return { total: pasos.length, activoIdx: -1, texto: "Ruta completa", completado: false };
    }
    if (gState.completado) {
      return {
        total: Math.max(1, pasos.length),
        activoIdx: Math.max(1, pasos.length),
        texto: "Completado",
        completado: true,
      };
    }
    if (gState.ramaActiva) {
      const subpasos = gState.ramaActiva.pasos || [];
      const totalSub = Math.max(1, subpasos.length);
      return {
        total: totalSub,
        activoIdx: gState.idxSubpaso,
        texto: `Paso ${gState.idxSubpaso + 1} de ${totalSub}`,
        completado: false,
      };
    }
    const total = Math.max(1, pasos.length);
    return {
      total,
      activoIdx: gState.idxBloque,
      texto: `Paso ${Math.min(gState.idxBloque + 1, total)} de ${total}`,
      completado: false,
    };
  }

  function renderGuideWidget(slot, gState) {
    slot.textContent = "";
    const guia = gState.guia;
    if (!guia) return;

    const stage = createEl("section", { className: "guide-stage" });

    // Cabecera limpia con avatar Shiro-ls, título, puntos de paso y botones
    const head = createEl("header", { className: "guide-stage-head" });
    const identity = createEl("div", { className: "guide-stage-identity" });
    const avatarBox = createEl("div", { className: "guide-stage-avatar" });
    avatarBox.appendChild(createShiroLogo("shiro-logo-avatar"));

    const headLeft = createEl("div", { className: "guide-head-left" });
    const titleEl = createEl("h2", { className: "guide-head-title" });
    const stepMetaEl = createEl("div", { className: "guide-step-meta" });
    const dotsEl = createEl("span", {
      className: "guide-dots",
      attrs: { "aria-hidden": "true" },
    });
    const stepLabelEl = createEl("span", { className: "guide-step-label" });
    const branchTagEl = createEl("span", { className: "branch-tag", attrs: { hidden: "" } });
    stepMetaEl.append(dotsEl, stepLabelEl, branchTagEl);
    headLeft.append(titleEl, stepMetaEl);
    identity.append(avatarBox, headLeft);

    const headTools = createEl("div", { className: "guide-head-tools" });
    const shortcutsBtn = createEl("button", {
      className: "pill-btn",
      attrs: { type: "button", "aria-expanded": "false" },
    });
    shortcutsBtn.append(createIcon("kbd"), document.createTextNode("Atajos"));

    const routeBtn = createEl("button", {
      className: "pill-btn",
      attrs: { type: "button", "aria-pressed": "false" },
    });
    const routeBtnLabel = createEl("span", { text: "Ruta completa" });
    routeBtn.append(createIcon("route"), routeBtnLabel);

    headTools.append(shortcutsBtn, routeBtn);
    head.append(identity, headTools);
    stage.appendChild(head);

    // Banner de retorno si se entró a una guía de rescate
    const rescueBannerSlot = createEl("div");
    stage.appendChild(rescueBannerSlot);

    // Drawer desplegable de atajos
    const shortcutsDrawer = createEl("div", { className: "shortcuts-drawer", attrs: { hidden: "" } });
    stage.appendChild(shortcutsDrawer);

    // Cuerpo dinámico con prioridad al GIF + transición suave
    const bodyEl = createEl("div", { className: "guide-card-body" });
    stage.appendChild(bodyEl);

    slot.appendChild(stage);

    const actualizarCabeceraYProgreso = () => {
      const g = gState.guia;
      titleEl.textContent = g.titulo || "Guía interactiva";

      const infoPasos = obtenerIndicadorPasos(gState);
      dotsEl.textContent = "";
      const maxDots = Math.min(infoPasos.total, 10);
      for (let i = 0; i < maxDots; i += 1) {
        const dot = createEl("span", { className: "guide-dot" });
        if (infoPasos.completado) {
          dot.classList.add("is-complete");
        } else if (i === infoPasos.activoIdx) {
          dot.classList.add("is-active");
        } else if (i < infoPasos.activoIdx) {
          dot.classList.add("is-done");
        }
        dotsEl.appendChild(dot);
      }
      stepLabelEl.textContent = infoPasos.texto;

      if (gState.ramaActiva && gState.ramaActiva.etiqueta_boton && gState.vista !== "ruta_completa" && !gState.completado) {
        branchTagEl.textContent = gState.ramaActiva.etiqueta_boton;
        branchTagEl.hidden = false;
      } else {
        branchTagEl.hidden = true;
      }

      const atajos = g.atajo_teclado;
      const tieneAtajos = Boolean(
        atajos &&
          ((atajos.windows && !atajos.windows.toLowerCase().includes("sin atajo")) ||
            (atajos.mac && !atajos.mac.toLowerCase().includes("sin atajo")))
      );
      shortcutsBtn.hidden = !tieneAtajos;
      shortcutsBtn.classList.toggle("is-active", gState.atajosAbiertos);
      shortcutsBtn.setAttribute("aria-expanded", String(gState.atajosAbiertos));

      if (tieneAtajos && gState.atajosAbiertos) {
        shortcutsDrawer.textContent = "";
        const winPair = createEl("span", { className: "shortcut-pair" });
        winPair.append(
          document.createTextNode("Win"),
          createEl("kbd", { className: "kbd", text: atajos.windows || "—" })
        );
        const macPair = createEl("span", { className: "shortcut-pair" });
        macPair.append(
          document.createTextNode("Mac"),
          createEl("kbd", { className: "kbd", text: atajos.mac || "—" })
        );
        if (appState.soActivo === "mac") {
          shortcutsDrawer.append(macPair, winPair);
        } else {
          shortcutsDrawer.append(winPair, macPair);
        }
        shortcutsDrawer.hidden = false;
      } else {
        shortcutsDrawer.hidden = true;
      }

      const enRuta = gState.vista === "ruta_completa";
      routeBtnLabel.textContent = enRuta ? "Paso a paso" : "Ruta completa";
      routeBtn.classList.toggle("is-active", enRuta);
      routeBtn.setAttribute("aria-pressed", String(enRuta));

      // Banner retorno desde rescate
      rescueBannerSlot.textContent = "";
      if (gState.pilaRetorno.length > 0) {
        const prev = gState.pilaRetorno[gState.pilaRetorno.length - 1];
        const bar = createEl("div", { className: "rescue-return-bar" });
        bar.appendChild(
          createEl("span", {
            className: "rescue-return-copy",
            text: `Rescate activo · Volverás a: ${prev.guia.titulo}`,
          })
        );
        const backGuiaBtn = createEl("button", {
          className: "btn btn-amber btn-sm",
          text: "Volver a mi guía",
          attrs: { type: "button" },
        });
        backGuiaBtn.addEventListener("click", () => {
          const snap = gState.pilaRetorno.pop();
          Object.assign(gState, snap, { rescateAbierto: false, rescateError: "" });
          refrescarConFade();
        });
        bar.appendChild(backGuiaBtn);
        rescueBannerSlot.appendChild(bar);
      }
    };

    const abrirRescateEnTarjeta = async (guiaRescateId) => {
      if (!guiaRescateId || gState.cargandoRescate) return;

      // Evitar bucle sobre la misma guía activa
      if (gState.guia && gState.guia.id === guiaRescateId) {
        gState.rescateError = "Ya te encuentras en esta guía.";
        pintarCuerpo();
        return;
      }

      // Evitar bucles circulares (ej. ai_001 -> ai_124 -> ai_001): volver limpiamente al snapshot previo
      const idxExistente = gState.pilaRetorno.findIndex(
        (snap) => snap && snap.guia && snap.guia.id === guiaRescateId
      );
      if (idxExistente !== -1) {
        const snap = gState.pilaRetorno[idxExistente];
        gState.pilaRetorno = gState.pilaRetorno.slice(0, idxExistente);
        Object.assign(gState, snap, {
          rescateAbierto: false,
          rescateError: "",
          cargandoRescate: false,
        });
        refrescarConFade();
        showToast(`Volviste a: ${snap.guia.titulo}`);
        return;
      }

      // Acotar profundidad máxima del stack de rescates
      if (gState.pilaRetorno.length >= MAX_PROFUNDIDAD_RESCATE) {
        gState.rescateError =
          "Ya tienes varias guías de rescate abiertas. Vuelve a tu guía anterior antes de abrir otra.";
        pintarCuerpo();
        return;
      }

      gState.cargandoRescate = true;
      try {
        const resp = await apiFetch(`/guia/${encodeURIComponent(guiaRescateId)}`);
        const data = await resp.json().catch(() => null);
        if (!resp.ok || !data || !data.guia) {
          throw new Error((data && data.detail) || "Guía de rescate no disponible.");
        }
        gState.pilaRetorno.push({
          guia: gState.guia,
          ramaSugerida: gState.ramaSugerida,
          idxBloque: gState.idxBloque,
          ramaActiva: gState.ramaActiva,
          idxSubpaso: gState.idxSubpaso,
          completado: gState.completado,
          historial: gState.historial.slice(),
          vista: gState.vista,
          atajosAbiertos: gState.atajosAbiertos,
        });
        Object.assign(gState, crearEstadoGuia(data.guia, null), {
          pilaRetorno: gState.pilaRetorno,
        });
        refrescarConFade();
      } catch (err) {
        gState.rescateError = err.message || "No se pudo cargar la guía de rescate.";
        pintarCuerpo();
      } finally {
        gState.cargandoRescate = false;
      }
    };

    const pintarCuerpo = () => {
      actualizarCabeceraYProgreso();
      bodyEl.textContent = "";

      if (gState.vista === "ruta_completa") {
        bodyEl.appendChild(buildRutaCompleta(gState, () => {
          gState.vista = "pasos";
          refrescarConFade();
        }));
        return;
      }

      if (gState.completado) {
        bodyEl.appendChild(
          buildCompletado(gState, () => {
            Object.assign(gState, crearEstadoGuia(gState.guia, gState.ramaSugerida), {
              pilaRetorno: gState.pilaRetorno,
            });
            refrescarConFade();
          }, () => {
            if (gState.pilaRetorno.length > 0) {
              const snap = gState.pilaRetorno.pop();
              Object.assign(gState, snap, { rescateAbierto: false, rescateError: "" });
              refrescarConFade();
            }
          })
        );
        return;
      }

      const pasos = gState.guia.pasos || [];
      const bloque = pasos[gState.idxBloque];
      if (!bloque) {
        gState.completado = true;
        pintarCuerpo();
        return;
      }

      if (bloque.tipo === "bifurcacion" && !gState.ramaActiva) {
        bodyEl.appendChild(
          buildBifurcacion(gState, bloque, pasos.length, (rama) => {
            gState.historial.push({
              idxBloque: gState.idxBloque,
              ramaActiva: null,
              idxSubpaso: 0,
            });
            const pasosRama = Array.isArray(rama.pasos) ? rama.pasos : [];
            if (pasosRama.length > 0) {
              gState.ramaActiva = rama;
              gState.idxSubpaso = 0;
            } else {
              gState.idxBloque += 1;
              if (gState.idxBloque >= pasos.length) gState.completado = true;
            }
            refrescarConFade();
          }, () => {
            if (gState.historial.length === 0) return;
            const prev = gState.historial.pop();
            Object.assign(gState, prev, { completado: false, rescateAbierto: false, rescateError: "" });
            refrescarConFade();
          })
        );
        return;
      }

      const paso = gState.ramaActiva
        ? (gState.ramaActiva.pasos || [])[gState.idxSubpaso]
        : bloque;

      if (!paso) {
        gState.completado = true;
        pintarCuerpo();
        return;
      }

      bodyEl.appendChild(
        buildPasoNormal(
          gState,
          paso,
          pasos.length,
          () => {
            gState.historial.push({
              idxBloque: gState.idxBloque,
              ramaActiva: gState.ramaActiva,
              idxSubpaso: gState.idxSubpaso,
            });
            gState.rescateAbierto = false;
            gState.rescateError = "";
            gState.dudaPasoAbierta = false;
            gState.dudaPasoRespuesta = "";
            if (gState.ramaActiva) {
              if (gState.idxSubpaso + 1 < (gState.ramaActiva.pasos || []).length) {
                gState.idxSubpaso += 1;
              } else {
                gState.idxBloque += 1;
                gState.ramaActiva = null;
                gState.idxSubpaso = 0;
              }
            } else {
              gState.idxBloque += 1;
            }
            if (gState.idxBloque >= pasos.length) gState.completado = true;
            refrescarConFade();
          },
          () => {
            if (gState.historial.length === 0) return;
            const prev = gState.historial.pop();
            Object.assign(gState, prev, { completado: false, rescateAbierto: false, rescateError: "" });
            refrescarConFade();
          },
          () => {
            gState.rescateAbierto = !gState.rescateAbierto;
            gState.rescateError = "";
            if (gState.rescateAbierto && gState.guia) {
              apiFetch("/evento/rescate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  programa: gState.guia.programa || appState.programa,
                  guia_id: gState.guia.id || "",
                  guia_titulo: gState.guia.titulo || "",
                  paso_titulo: paso.titulo_corto || "",
                  guia_rescate_id: (paso.rescate && paso.rescate.guia_rescate_id) || null,
                }),
              }).catch(() => {});
            }
            pintarCuerpo();
          },
          abrirRescateEnTarjeta,
          () => {
            gState.dudaPasoAbierta = !gState.dudaPasoAbierta;
            pintarCuerpo();
          },
          async (preguntaPaso) => {
            if (!gState.guia || !preguntaPaso || gState.dudaPasoCargando) return;
            gState.dudaPasoCargando = true;
            gState.dudaPasoRespuesta = "Consultando este paso...";
            pintarCuerpo();
            try {
              const resp = await apiFetch("/preguntar/paso", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  guia_id: gState.guia.id,
                  paso_indice: gState.idxBloque,
                  rama_id: gState.ramaActiva ? gState.ramaActiva.id_rama : null,
                  subpaso_indice: gState.idxSubpaso,
                  pregunta: preguntaPaso,
                }),
              });
              const data = await resp.json().catch(() => null);
              if (!resp.ok || !data) throw new Error((data && data.detail) || "No se pudo consultar el paso.");
              gState.dudaPasoRespuesta = data.respuesta || "";
            } catch (err) {
              gState.dudaPasoRespuesta = err.message || "No se pudo resolver la duda del paso.";
            } finally {
              gState.dudaPasoCargando = false;
              pintarCuerpo();
            }
          }
        )
      );
    };

    const refrescarConFade = () => swapWithFade(bodyEl, pintarCuerpo);

    shortcutsBtn.addEventListener("click", () => {
      gState.atajosAbiertos = !gState.atajosAbiertos;
      actualizarCabeceraYProgreso();
    });

    routeBtn.addEventListener("click", () => {
      gState.vista = gState.vista === "ruta_completa" ? "pasos" : "ruta_completa";
      refrescarConFade();
    });

    pintarCuerpo();
  }

  function buildMediaElement(paso, guia) {
    if (paso.media_existe && paso.media_url) {
      const esVideo =
        paso.media_tipo === "video" || /\.(mp4|webm)(\?.*)?$/i.test(paso.media_url);
      const stage = createEl("div", { className: "step-media-stage" });

      if (esVideo) {
        const video = createEl("video", {
          className: "step-media-img",
          attrs: {
            src: paso.media_url,
            autoplay: "",
            loop: "",
            muted: "",
            playsinline: "",
            preload: "metadata",
            "aria-label": paso.titulo_corto || "Demostración en video del paso",
          },
        });
        video.muted = true;

        const controls = createEl("div", { className: "video-controls-bar" });
        const pauseBtn = createEl("button", {
          className: "video-ctrl-btn",
          text: "Pausar",
          attrs: { type: "button" },
        });
        pauseBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (video.paused) {
            video.play().catch(() => {});
            pauseBtn.textContent = "Pausar";
          } else {
            video.pause();
            pauseBtn.textContent = "Reanudar";
          }
        });

        const replayBtn = createEl("button", {
          className: "video-ctrl-btn",
          text: "↺",
          attrs: { type: "button", title: "Reiniciar desde 0", "aria-label": "Reiniciar desde 0" },
        });
        replayBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          video.currentTime = 0;
          video.play().catch(() => {});
          pauseBtn.textContent = "Pausar";
        });

        const slowBtn = createEl("button", {
          className: "video-ctrl-btn",
          text: "1×",
          attrs: { type: "button", title: "Alternar cámara lenta 0.5×" },
        });
        slowBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const lento = video.playbackRate > 0.75;
          video.playbackRate = lento ? 0.5 : 1.0;
          slowBtn.textContent = lento ? "0.5×" : "1×";
          slowBtn.classList.toggle("is-active", lento);
        });

        const zoomBtn = createEl("button", {
          className: "video-ctrl-btn",
          text: "Ampliar",
          attrs: { type: "button" },
        });
        zoomBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          abrirModalZoom(paso.media_url, paso.titulo_corto || "Demostración visual", true);
        });

        controls.append(pauseBtn, replayBtn, slowBtn, zoomBtn);
        video.addEventListener("error", () => {
          if (stage.parentNode) stage.parentNode.replaceChild(buildQuietMediaNote(paso.media, guia), stage);
        });
        stage.append(video, controls);
        return stage;
      }

      const trigger = createEl("button", {
        className: "step-media-trigger",
        attrs: {
          type: "button",
          title: "Clic para ampliar y hacer zoom",
          "aria-label": `Ampliar demostración: ${paso.titulo_corto || "paso visual"}`,
        },
      });
      const img = createEl("img", {
        className: "step-media-img",
        attrs: {
          src: paso.media_url,
          alt: paso.titulo_corto || "Demostración visual del paso",
          loading: "lazy",
        },
      });
      trigger.addEventListener("click", () => {
        abrirModalZoom(paso.media_url, paso.titulo_corto || "Demostración visual", false);
      });
      img.addEventListener("error", () => {
        if (stage.parentNode) stage.parentNode.replaceChild(buildQuietMediaNote(paso.media, guia), stage);
      });
      trigger.appendChild(img);
      stage.appendChild(trigger);
      return stage;
    }
    return buildQuietMediaNote(paso.media, guia);
  }

  function buildQuietMediaNote(mediaPath, guia) {
    const card = createEl("div", {
      className: "fallback-visual-card",
      attrs: mediaPath ? { title: `Archivo visual esperado: ${mediaPath}` } : {},
    });

    const ruta = guia && guia.ruta_resumen ? String(guia.ruta_resumen) : "";
    if (ruta) {
      const bc = createEl("div", { className: "fallback-breadcrumb", attrs: { "aria-label": "Ruta visual" } });
      const partes = ruta.split(">").map((s) => s.trim()).filter(Boolean);
      partes.forEach((parte, idx) => {
        if (idx > 0) bc.appendChild(createEl("span", { className: "fallback-crumb-sep", text: "▸" }));
        bc.appendChild(createEl("span", { className: "fallback-crumb", text: parte }));
      });
      card.appendChild(bc);
    }

    const atajos = guia && guia.atajo_teclado;
    const atajoTexto = atajos
      ? (appState.soActivo === "mac" ? (atajos.mac || atajos.windows) : (atajos.windows || atajos.mac))
      : "";
    if (atajoTexto && !atajoTexto.toLowerCase().includes("sin atajo")) {
      const row = createEl("div", { className: "fallback-kbd-row" });
      row.append(
        document.createTextNode(appState.soActivo === "mac" ? "Atajo Mac:" : "Atajo Win:"),
        createEl("kbd", { className: "kbd", text: atajoTexto })
      );
      card.appendChild(row);
    }

    const note = createEl("div", { className: "fallback-note-subtle" });
    note.append(createIcon("film"), createEl("span", { text: "Animación visual en preparación" }));
    card.appendChild(note);
    return card;
  }

  function buildPasoNormal(
    gState,
    paso,
    _totalBloques,
    onNext,
    onBack,
    onToggleRescue,
    onOpenRescue,
    onToggleStepAsk,
    onSubmitStepAsk
  ) {
    const stageWrap = createEl("div", { className: "step-stage" });

    // 1. Video o GIF protagonista (o ruta visual enriquecida)
    stageWrap.appendChild(buildMediaElement(paso, gState.guia));

    // 2. Barra flotante superpuesta en la parte inferior del GIF
    const floatingBar = createEl("div", { className: "step-floating-bar" });

    const copy = createEl("p", { className: "step-floating-copy" });
    if (paso.titulo_corto) {
      copy.appendChild(createEl("strong", { text: paso.titulo_corto }));
      if (paso.texto) {
        copy.appendChild(document.createTextNode(` — ${paso.texto}`));
      }
    } else {
      copy.appendChild(document.createTextNode(paso.texto || ""));
    }
    floatingBar.appendChild(copy);

    const actions = createEl("div", { className: "step-floating-actions" });

    if (gState.historial.length > 0) {
      const backBtn = createEl("button", {
        className: "btn btn-ghost",
        attrs: { type: "button", title: "Paso anterior" },
      });
      backBtn.append(createIcon("back"), document.createTextNode("Atrás"));
      backBtn.addEventListener("click", onBack);
      actions.appendChild(backBtn);
    }

    const nextBtn = createEl("button", {
      className: "btn btn-primary",
      attrs: { type: "button" },
    });
    nextBtn.append(createIcon("check"), document.createTextNode(paso.confirmacion || "Siguiente"));
    nextBtn.addEventListener("click", onNext);
    actions.appendChild(nextBtn);

    const rescate = paso.rescate;
    if (rescate && (rescate.aviso || rescate.guia_rescate_id)) {
      const rescueBtn = createEl("button", {
        className: `btn btn-rescue${gState.rescateAbierto ? " is-open" : ""}`,
        attrs: { type: "button", "aria-expanded": String(gState.rescateAbierto) },
      });
      rescueBtn.append(
        createIcon("help"),
        document.createTextNode(rescate.etiqueta || "No lo encuentro")
      );
      rescueBtn.addEventListener("click", onToggleRescue);
      actions.appendChild(rescueBtn);
    }

    if (onToggleStepAsk) {
      const askBtn = createEl("button", {
        className: "btn btn-ghost",
        text: "¿Duda en este paso?",
        attrs: { type: "button", "aria-expanded": String(Boolean(gState.dudaPasoAbierta)) },
      });
      askBtn.addEventListener("click", onToggleStepAsk);
      actions.appendChild(askBtn);
    }

    floatingBar.appendChild(actions);
    stageWrap.appendChild(floatingBar);

    if (gState.dudaPasoAbierta && onSubmitStepAsk) {
      const askDrawer = createEl("div", { className: "step-ask-drawer", attrs: { role: "region" } });
      const askForm = createEl("form", { className: "step-ask-form" });
      const askInput = createEl("input", {
        className: "step-ask-input",
        attrs: {
          type: "text",
          maxlength: "250",
          placeholder: "Pregunta puntual sobre este paso (ej. ¿qué significa tolerancia?)",
          autocomplete: "off",
        },
      });
      const askSend = createEl("button", {
        className: "btn btn-primary btn-sm",
        text: gState.dudaPasoCargando ? "..." : "Preguntar",
        attrs: { type: "submit" },
      });
      askSend.disabled = Boolean(gState.dudaPasoCargando);
      askForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const q = askInput.value.trim();
        if (q.length >= 2) onSubmitStepAsk(q);
      });
      askForm.append(askInput, askSend);
      askDrawer.appendChild(askForm);
      if (gState.dudaPasoRespuesta) {
        const reply = createEl("p", { className: "step-ask-reply" });
        renderFormattedProse(reply, gState.dudaPasoRespuesta, false);
        askDrawer.appendChild(reply);
      }
      stageWrap.appendChild(askDrawer);
    }

    if (rescate && gState.rescateAbierto) {
      const drawer = createEl("div", { className: "rescue-drawer", attrs: { role: "region" } });
      drawer.appendChild(
        createEl("p", {
          className: "rescue-drawer-text",
          text: rescate.aviso || "Abre la guía de rescate para resolver este paso.",
        })
      );
      if (rescate.guia_rescate_id && (!gState.guia || gState.guia.id !== rescate.guia_rescate_id)) {
        const snapEnPila = gState.pilaRetorno.find(
          (snap) => snap && snap.guia && snap.guia.id === rescate.guia_rescate_id
        );
        const rActions = createEl("div", { className: "rescue-drawer-actions" });
        const openBtn = createEl("button", {
          className: "btn btn-amber",
          attrs: { type: "button" },
        });
        const labelAccion = snapEnPila
          ? `Volver a ${snapEnPila.guia.titulo}`
          : "Abrir guía de rescate";
        openBtn.append(document.createTextNode(labelAccion), createIcon("arrow"));
        openBtn.addEventListener("click", () => onOpenRescue(rescate.guia_rescate_id));
        rActions.appendChild(openBtn);
        drawer.appendChild(rActions);
      }
      if (gState.rescateError) {
        drawer.appendChild(
          createEl("p", {
            className: "composer-feedback",
            text: gState.rescateError,
          })
        );
      }
      stageWrap.appendChild(drawer);
    }

    return stageWrap;
  }

  function buildBifurcacion(gState, bloque, _totalBloques, onChoose, onBack) {
    const card = createEl("div", { className: "guide-panel-card" });

    card.appendChild(
      createEl("h3", {
        className: "step-heading",
        text: bloque.pregunta || "¿Qué necesitas hacer?",
      })
    );

    const list = createEl("div", { className: "branch-list" });
    (bloque.ramas || []).forEach((rama) => {
      const esSugerida =
        gState.ramaSugerida &&
        rama.etiqueta_boton &&
        rama.etiqueta_boton === gState.ramaSugerida;

      const btn = createEl("button", {
        className: `branch-card-btn${esSugerida ? " is-suggested" : ""}`,
        attrs: { type: "button" },
      });
      btn.appendChild(createEl("span", { text: rama.etiqueta_boton || "Opción" }));

      if (esSugerida) {
        btn.appendChild(createEl("span", { className: "branch-suggested-pill", text: "Sugerida" }));
      } else {
        btn.appendChild(createIcon("arrow"));
      }

      btn.addEventListener("click", () => onChoose(rama));
      list.appendChild(btn);
    });
    card.appendChild(list);

    if (gState.historial.length > 0) {
      const backBtn = createEl("button", {
        className: "btn btn-ghost",
        text: "Atrás",
        attrs: { type: "button" },
      });
      backBtn.addEventListener("click", onBack);
      card.appendChild(backBtn);
    }

    return card;
  }

  function buildCompletado(gState, onRepeat, onReturnPrevious) {
    const box = createEl("div", { className: "guide-panel-card completion-box" });

    const header = createEl("div", { className: "completion-header" });
    const icon = createEl("div", { className: "completion-check" });
    icon.appendChild(createIcon("check"));
    header.append(icon, createEl("h3", { className: "completion-title", text: "¡Listo! Guía completada" }));
    box.appendChild(header);

    if (gState.guia.consejo_profe) {
      const tip = createEl("div", { className: "tip-card" });
      const label = createEl("strong", { text: "Consejo: " });
      tip.append(label, document.createTextNode(gState.guia.consejo_profe));
      box.appendChild(tip);
    }

    const actions = createEl("div", { className: "step-actions" });
    if (gState.pilaRetorno.length > 0) {
      const retBtn = createEl("button", {
        className: "btn btn-primary",
        text: "Volver a mi guía anterior",
        attrs: { type: "button" },
      });
      retBtn.addEventListener("click", onReturnPrevious);
      actions.appendChild(retBtn);
    }

    const repeatBtn = createEl("button", {
      className: gState.pilaRetorno.length > 0 ? "btn btn-ghost" : "btn btn-primary",
      text: "Repetir pasos",
      attrs: { type: "button" },
    });
    repeatBtn.addEventListener("click", onRepeat);
    actions.appendChild(repeatBtn);

    box.appendChild(actions);
    return box;
  }

  function buildRutaCompleta(gState, onBackToSteps) {
    const wrap = createEl("div", { className: "guide-panel-card" });
    const guia = gState.guia;

    if (guia.ruta_resumen) {
      wrap.appendChild(createEl("div", { className: "route-summary", text: guia.ruta_resumen }));
    }

    const list = createEl("div", { className: "route-steps" });
    let num = 1;
    (guia.pasos || []).forEach((bloque) => {
      if (bloque.tipo === "bifurcacion") {
        const item = createEl("div", { className: "route-item" });
        item.appendChild(
          createEl("p", { className: "route-item-title", text: bloque.pregunta || "Opciones" })
        );
        const bWrap = createEl("div", { className: "route-branch-block" });
        (bloque.ramas || []).forEach((rama) => {
          const rDiv = createEl("div");
          rDiv.appendChild(
            createEl("p", { className: "route-item-title", text: rama.etiqueta_boton || "Opción" })
          );
          (rama.pasos || []).forEach((sp) => {
            rDiv.appendChild(createEl("p", { className: "route-item-text", text: sp.texto || "" }));
          });
          bWrap.appendChild(rDiv);
        });
        item.appendChild(bWrap);
        list.appendChild(item);
      } else {
        const item = createEl("div", { className: "route-item" });
        item.append(
          createEl("p", {
            className: "route-item-title",
            text: `${num}. ${bloque.titulo_corto || `Paso ${num}`}`,
          }),
          createEl("p", { className: "route-item-text", text: bloque.texto || "" })
        );
        list.appendChild(item);
        num += 1;
      }
    });
    wrap.appendChild(list);

    if (guia.consejo_profe) {
      const tip = createEl("div", { className: "tip-card", attrs: { style: "margin-bottom: 14px" } });
      tip.append(createEl("strong", { text: "Consejo: " }), document.createTextNode(guia.consejo_profe));
      wrap.appendChild(tip);
    }

    const backBtn = createEl("button", {
      className: "btn btn-ghost",
      text: "Volver a paso a paso",
      attrs: { type: "button" },
    });
    backBtn.addEventListener("click", onBackToSteps);
    wrap.appendChild(backBtn);

    return wrap;
  }

  function renderAlternativasWidget(slot, alternativas, guiaActualId, abrirPorDefecto) {
    slot.textContent = "";
    const visibles = alternativas.filter((a) => a && a.id && a.id !== guiaActualId);
    if (visibles.length === 0) return;

    const wrap = createEl("div", { className: "alternatives-disclosure" });
    let abierto = Boolean(abrirPorDefecto);

    const toggleBtn = createEl("button", {
      className: "alternatives-toggle",
      attrs: { type: "button", "aria-expanded": String(abierto) },
    });
    const labelText = abrirPorDefecto
      ? `Quizás buscabas (${visibles.length})`
      : `Otras guías relacionadas (${visibles.length})`;
    const chev = createIcon("chevron");
    chev.classList.add("chevron-icon");
    toggleBtn.append(document.createTextNode(labelText), chev);

    const itemsBox = createEl("div", {
      className: "alternatives-items",
      attrs: abierto ? {} : { hidden: "" },
    });

    visibles.forEach((alt) => {
      const chip = createEl("button", {
        className: "alt-chip",
        attrs: { type: "button" },
      });
      if (alt.programa && PROGRAM_BADGES[alt.programa] && (appState.programa === "todos" || alt.programa !== appState.programa)) {
        chip.appendChild(createEl("span", { className: "alt-chip-prog", text: PROGRAM_BADGES[alt.programa] }));
      }
      chip.appendChild(document.createTextNode(alt.titulo || alt.id));
      chip.addEventListener("click", () => abrirGuiaDirectaComoTurno(alt.id, alt.titulo));
      itemsBox.appendChild(chip);
    });

    toggleBtn.addEventListener("click", () => {
      abierto = !abierto;
      toggleBtn.setAttribute("aria-expanded", String(abierto));
      if (abierto) {
        itemsBox.hidden = false;
      } else {
        fadeOutAndHide(itemsBox);
      }
    });

    wrap.append(toggleBtn, itemsBox);
    slot.appendChild(wrap);
  }

  // =========================================================================
  // 7B. MODAL INTERACTIVO DE ZOOM Y PANEO DE GIFS
  // =========================================================================
  const zoomState = {
    abierto: false,
    escala: 1,
    minEscala: 1,
    maxEscala: 4.5,
    panX: 0,
    panY: 0,
    arrastrando: false,
    movioEnArrastre: false,
    inicioX: 0,
    inicioY: 0,
    panInicioX: 0,
    panInicioY: 0,
    punteros: new Map(),
    distanciaPinchInicial: 0,
    escalaPinchInicial: 1,
  };

  function acotarPaneo(x, y, escala) {
    if (escala <= 1 || !dom.zoomModalImg || !dom.zoomModalStage) {
      return { x: 0, y: 0 };
    }
    const baseW = dom.zoomModalImg.offsetWidth || 0;
    const baseH = dom.zoomModalImg.offsetHeight || 0;
    const stageRect = dom.zoomModalStage.getBoundingClientRect();
    const maxX = Math.max(
      (baseW * (escala - 1)) / 2,
      (baseW * escala - stageRect.width) / 2 + 80
    );
    const maxY = Math.max(
      (baseH * (escala - 1)) / 2,
      (baseH * escala - stageRect.height) / 2 + 80
    );
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }

  function aplicarTransformZoom({ inmediato = false } = {}) {
    if (!dom.zoomModalImg) return;
    const clamped = acotarPaneo(zoomState.panX, zoomState.panY, zoomState.escala);
    zoomState.panX = clamped.x;
    zoomState.panY = clamped.y;

    dom.zoomModalImg.classList.toggle("is-dragging", inmediato);
    dom.zoomModalImg.classList.toggle("is-zoomed", zoomState.escala > 1.01);
    dom.zoomModalImg.style.transform = `translate3d(${zoomState.panX}px, ${zoomState.panY}px, 0) scale(${zoomState.escala})`;

    if (dom.zoomLevelBtn) {
      dom.zoomLevelBtn.textContent = `${Math.round(zoomState.escala * 100)}%`;
    }
    if (dom.zoomOutBtn) {
      dom.zoomOutBtn.disabled = zoomState.escala <= zoomState.minEscala + 0.01;
    }
    if (dom.zoomInBtn) {
      dom.zoomInBtn.disabled = zoomState.escala >= zoomState.maxEscala - 0.01;
    }
  }

  function fijarZoomEnPunto(nuevaEscala, clientX = null, clientY = null, { inmediato = false } = {}) {
    const escalaAnterior = zoomState.escala;
    const clampedScale = Math.max(
      zoomState.minEscala,
      Math.min(zoomState.maxEscala, Number(nuevaEscala.toFixed(3)))
    );

    if (clampedScale <= 1.01) {
      zoomState.escala = 1;
      zoomState.panX = 0;
      zoomState.panY = 0;
      aplicarTransformZoom({ inmediato });
      return;
    }

    if (clientX !== null && clientY !== null && dom.zoomModalStage) {
      const rect = dom.zoomModalStage.getBoundingClientRect();
      const relX = clientX - (rect.left + rect.width / 2);
      const relY = clientY - (rect.top + rect.height / 2);
      const factor = clampedScale / escalaAnterior;
      zoomState.panX = relX - (relX - zoomState.panX) * factor;
      zoomState.panY = relY - (relY - zoomState.panY) * factor;
    }

    zoomState.escala = clampedScale;
    aplicarTransformZoom({ inmediato });
  }

  function restablecerZoom() {
    zoomState.escala = 1;
    zoomState.panX = 0;
    zoomState.panY = 0;
    aplicarTransformZoom({ inmediato: false });
  }

  function abrirModalZoom(mediaUrl, titulo, esVideo = false) {
    if (!dom.zoomModal || !dom.zoomModalImg || !mediaUrl) return;
    cerrarDropdowns();
    zoomState.abierto = true;
    zoomState.punteros.clear();
    zoomState.arrastrando = false;

    dom.zoomModalTitle.textContent = titulo || "Demostración visual";
    if (esVideo && dom.zoomModalVideo) {
      dom.zoomModalImg.hidden = true;
      dom.zoomModalImg.src = "";
      dom.zoomModalVideo.hidden = false;
      dom.zoomModalVideo.src = mediaUrl;
      dom.zoomModalVideo.play().catch(() => {});
    } else {
      if (dom.zoomModalVideo) {
        dom.zoomModalVideo.pause();
        dom.zoomModalVideo.hidden = true;
        dom.zoomModalVideo.src = "";
      }
      dom.zoomModalImg.hidden = false;
      dom.zoomModalImg.src = mediaUrl;
      dom.zoomModalImg.alt = titulo || "Demostración ampliada";
    }
    dom.zoomModal.hidden = false;
    restablecerZoom();
    sincronizarPausaAmbiental();
    dom.zoomModal.focus({ preventScroll: true });
  }

  function cerrarModalZoom() {
    if (!dom.zoomModal || !zoomState.abierto) return;
    zoomState.abierto = false;
    zoomState.arrastrando = false;
    zoomState.punteros.clear();
    dom.zoomModal.hidden = true;
    dom.zoomModalImg.src = "";
    if (dom.zoomModalVideo) {
      dom.zoomModalVideo.pause();
      dom.zoomModalVideo.src = "";
      dom.zoomModalVideo.hidden = true;
    }
    restablecerZoom();
    sincronizarPausaAmbiental();
  }

  function inicializarModalZoom() {
    if (!dom.zoomModal || !dom.zoomModalStage || !dom.zoomModalImg) return;

    dom.zoomCloseBtn.addEventListener("click", cerrarModalZoom);
    dom.zoomResetBtn.addEventListener("click", restablecerZoom);
    dom.zoomLevelBtn.addEventListener("click", restablecerZoom);

    dom.zoomInBtn.addEventListener("click", () => {
      fijarZoomEnPunto(zoomState.escala + 0.5);
    });

    dom.zoomOutBtn.addEventListener("click", () => {
      fijarZoomEnPunto(zoomState.escala - 0.5);
    });

    // Zoom suave con rueda del mouse hacia el cursor
    dom.zoomModalStage.addEventListener(
      "wheel",
      (e) => {
        if (!zoomState.abierto) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1.18 : 1 / 1.18;
        fijarZoomEnPunto(zoomState.escala * delta, e.clientX, e.clientY, { inmediato: true });
      },
      { passive: false }
    );

    // Doble clic en el GIF para acercar/restablecer
    dom.zoomModalImg.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      if (zoomState.escala > 1.05) {
        restablecerZoom();
      } else {
        fijarZoomEnPunto(2.4, e.clientX, e.clientY, { inmediato: false });
      }
    });

    // Arrastrar para moverse por el GIF (mouse + táctil) y pinch-to-zoom
    dom.zoomModalStage.addEventListener("pointerdown", (e) => {
      if (!zoomState.abierto) return;
      zoomState.punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (zoomState.punteros.size === 2) {
        const pts = Array.from(zoomState.punteros.values());
        zoomState.distanciaPinchInicial = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        zoomState.escalaPinchInicial = zoomState.escala;
        zoomState.arrastrando = false;
        return;
      }

      if (e.target === dom.zoomModalImg && zoomState.escala > 1.01) {
        zoomState.arrastrando = true;
        zoomState.movioEnArrastre = false;
        zoomState.inicioX = e.clientX;
        zoomState.inicioY = e.clientY;
        zoomState.panInicioX = zoomState.panX;
        zoomState.panInicioY = zoomState.panY;
        dom.zoomModalImg.classList.add("is-dragging");
        try {
          dom.zoomModalStage.setPointerCapture(e.pointerId);
        } catch (_err) {
          // Ignorar si pointer capture no aplica
        }
      }
    });

    dom.zoomModalStage.addEventListener("pointermove", (e) => {
      if (!zoomState.abierto || !zoomState.punteros.has(e.pointerId)) return;
      zoomState.punteros.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (zoomState.punteros.size === 2 && zoomState.distanciaPinchInicial > 0) {
        const pts = Array.from(zoomState.punteros.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const cx = (pts[0].x + pts[1].x) / 2;
        const cy = (pts[0].y + pts[1].y) / 2;
        fijarZoomEnPunto(
          zoomState.escalaPinchInicial * (dist / zoomState.distanciaPinchInicial),
          cx,
          cy,
          { inmediato: true }
        );
        return;
      }

      if (!zoomState.arrastrando) return;
      const dx = e.clientX - zoomState.inicioX;
      const dy = e.clientY - zoomState.inicioY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        zoomState.movioEnArrastre = true;
      }
      zoomState.panX = zoomState.panInicioX + dx;
      zoomState.panY = zoomState.panInicioY + dy;
      aplicarTransformZoom({ inmediato: true });
    });

    const finalizarPuntero = (e) => {
      zoomState.punteros.delete(e.pointerId);
      if (zoomState.punteros.size < 2) {
        zoomState.distanciaPinchInicial = 0;
      }
      if (zoomState.arrastrando) {
        zoomState.arrastrando = false;
        dom.zoomModalImg.classList.remove("is-dragging");
      }
    };

    dom.zoomModalStage.addEventListener("pointerup", finalizarPuntero);
    dom.zoomModalStage.addEventListener("pointercancel", finalizarPuntero);

    // Clic en el fondo oscuro (fuera del GIF) cierra el modal
    dom.zoomModalStage.addEventListener("click", (e) => {
      if (e.target === dom.zoomModalStage && !zoomState.movioEnArrastre) {
        cerrarModalZoom();
      }
      zoomState.movioEnArrastre = false;
    });
  }

  // =========================================================================
  // 8. COMPOSER INTERACTIVO Y EVENTOS
  // =========================================================================
  function autoajustarTextarea() {
    const ta = dom.queryInput;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 132)}px`;
  }

  function actualizarEstadoBotonEnviar() {
    dom.submitBtn.disabled = appState.consultando || dom.queryInput.value.trim().length < 2;
    if (dom.stopBtn) {
      dom.stopBtn.hidden = !appState.consultando;
    }
  }

  function mostrarFeedbackComposer(texto) {
    dom.composerFeedback.textContent = texto;
    dom.composerFeedback.hidden = false;
  }

  function ocultarFeedbackComposer() {
    dom.composerFeedback.hidden = true;
    dom.composerFeedback.textContent = "";
  }

  function inicializarEventos() {
    // Menús desplegables superiores
    dom.catalogTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDropdown(dom.catalogTrigger, dom.catalogMenu, () => {
        dom.catalogFilterInput.value = "";
        renderCatalogoDropdown("");
        window.setTimeout(() => dom.catalogFilterInput.focus(), 40);
      });
    });

    dom.catalogFilterInput.addEventListener("input", () => {
      renderCatalogoDropdown(dom.catalogFilterInput.value);
    });

    if (dom.catalogScopeActive) {
      dom.catalogScopeActive.addEventListener("click", () => {
        appState.catalogoAlcance = "actual";
        actualizarPillsCatalogo();
        renderCatalogoDropdown(dom.catalogFilterInput.value);
      });
    }
    if (dom.catalogScopeAll) {
      dom.catalogScopeAll.addEventListener("click", () => {
        appState.catalogoAlcance = "todos";
        actualizarPillsCatalogo();
        renderCatalogoDropdown(dom.catalogFilterInput.value);
      });
    }
    if (dom.catalogOnlyRescues) {
      dom.catalogOnlyRescues.addEventListener("click", () => {
        appState.catalogoSoloRescates = !appState.catalogoSoloRescates;
        actualizarPillsCatalogo();
        renderCatalogoDropdown(dom.catalogFilterInput.value);
      });
    }

    dom.osSwitchBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const os = btn.dataset.os === "mac" ? "mac" : "windows";
        appState.soActivo = os;
        try { window.localStorage.setItem(STORAGE_OS_KEY, os); } catch (_e) {}
        actualizarUIOS();
        showToast(os === "mac" ? "Atajos configurados para Mac" : "Atajos configurados para Windows");
      });
    });

    if (dom.stopBtn) {
      dom.stopBtn.addEventListener("click", () => {
        if (appState.abortController) {
          appState.abortController.abort();
        }
      });
    }

    dom.statusTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDropdown(dom.statusTrigger, dom.statusMenu, verificarSaludServidor);
    });

    if (dom.accountTrigger && dom.accountMenu) {
      dom.accountTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleDropdown(dom.accountTrigger, dom.accountMenu);
      });
    }

    if (dom.accountLogoutBtn) {
      dom.accountLogoutBtn.addEventListener("click", cerrarSesionUsuario);
    }

    dom.fastModeToggle.addEventListener("change", () => {
      appState.modoRapido = dom.fastModeToggle.checked;
      showToast(appState.modoRapido ? "Modo instantáneo activado" : "Orientación con IA activada");
    });

    // Menú desplegable de programa en el composer
    dom.programTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleDropdown(dom.programTrigger, dom.programMenu);
    });

    dom.programOptions.forEach((opt) => {
      opt.addEventListener("click", () => {
        seleccionarPrograma(opt.dataset.programa || "illustrator", opt.dataset.badge || "Ai");
      });
    });

    // Panel de selección inicial / cambio de programa
    dom.selectorColumns.forEach((col) => {
      col.addEventListener("click", () => {
        const programa = col.dataset.selectProgram || "illustrator";
        const badge = col.dataset.badge || PROGRAM_BADGES[programa] || "Ai";
        cerrarPanelSeleccion({
          enfocarComposer: true,
          nuevoPrograma: programa,
          nuevoBadge: badge,
        });
      });
    });

    if (dom.selectorCloseBtn) {
      dom.selectorCloseBtn.addEventListener("click", () => {
        cerrarPanelSeleccion({ enfocarComposer: true });
      });
    }

    // Cerrar dropdowns o volver desde el selector al pulsar Escape
    document.addEventListener("click", (e) => {
      if (!appState.dropdownActivo) return;
      const { trigger, menu } = appState.dropdownActivo;
      if (!menu.contains(e.target) && !trigger.contains(e.target)) {
        cerrarDropdowns();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (zoomState.abierto) {
        if (e.key === "Escape") {
          cerrarModalZoom();
        } else if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          fijarZoomEnPunto(zoomState.escala + 0.5);
        } else if (e.key === "-") {
          e.preventDefault();
          fijarZoomEnPunto(zoomState.escala - 0.5);
        } else if (e.key === "0") {
          e.preventDefault();
          restablecerZoom();
        }
        return;
      }
      if (e.key === "Escape") {
        if (appState.selectorAbierto && appState.tieneProgramaGuardado) {
          cerrarPanelSeleccion({ enfocarComposer: true });
        } else {
          cerrarDropdowns();
        }
      }
    });

    // Nueva conversación / Abrir panel de selección desde "Shiro-ls"
    dom.newChatBtn.addEventListener("click", reiniciarConversacion);
    dom.brandHomeBtn.addEventListener("click", () => {
      abrirPanelSeleccion({ animar: true });
    });

    // Composer textarea (Enter envía, Shift+Enter salto de línea)
    dom.queryInput.addEventListener("input", () => {
      autoajustarTextarea();
      actualizarEstadoBotonEnviar();
      ocultarFeedbackComposer();
    });

    dom.queryInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (!dom.submitBtn.disabled) {
          enviarConsulta(dom.queryInput.value);
        }
      }
    });

    dom.chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      enviarConsulta(dom.queryInput.value);
    });

    // Pausar animaciones ambientales cuando la pestaña está oculta o durante scroll activo
    document.addEventListener("visibilitychange", sincronizarPausaAmbiental);
    if (dom.chatViewport) {
      dom.chatViewport.addEventListener(
        "scroll",
        () => {
          if (!appState.scrollingActivo) {
            appState.scrollingActivo = true;
            sincronizarPausaAmbiental();
          }
          window.clearTimeout(appState.ambientScrollTimer);
          appState.ambientScrollTimer = window.setTimeout(() => {
            appState.scrollingActivo = false;
            sincronizarPausaAmbiental();
          }, 250);
        },
        { passive: true }
      );
    }
  }

  // Arranque inicial
  inicializarEventos();
  inicializarModalZoom();
  const programaPersistido = leerProgramaGuardado();
  if (programaPersistido) {
    appState.tieneProgramaGuardado = true;
    document.documentElement.removeAttribute("data-selector-open");
    if (dom.programSelectorScreen) dom.programSelectorScreen.hidden = true;
    seleccionarPrograma(programaPersistido, PROGRAM_BADGES[programaPersistido], {
      persistir: false,
      enfocarInput: true,
    });
    animarEntradaElemento(dom.appShell, "is-view-entering", VIEW_ENTER_MS);
  } else {
    appState.tieneProgramaGuardado = false;
    abrirPanelSeleccion({ animar: false });
  }
  sincronizarPausaAmbiental();
  actualizarUIOS();
  actualizarEstadoBotonEnviar();
  cargarUsuarioActual();
  verificarSaludServidor();
  cargarCatalogoGuias();
})();
