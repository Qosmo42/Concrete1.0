import { accentColor, type Settings } from "../settings";
import { roleSelector, type Role, type RoleSelectors } from "./discovery";
import { artRouteCss, sharedHeroCss } from "./artRoute";
import {
  accent,
  buttonCss,
  detailAndLaunchCss,
  panelGlass,
  panelBlur,
  nativeBlur,
  type FrostPolicy,
  modalBackdropCss,
  gameContextMenuCss,
  powerMenuCss,
  sideMenuCss,
  soft,
} from "./surfaces";

export const STYLE_ID = "frosted-fluorite-styles";
const SCOPE = "html[data-frosted-fluorite]";

function rgb(hex: string): string {
  return hex
    .slice(1)
    .match(/../g)!
    .map((pair) => parseInt(pair, 16))
    .join(", ");
}

export function tokensCss(settings: Settings): string {
  const accent = accentColor(settings);
  const alpha = settings.opacity / 100;
  const tint = settings.tint * 0.32;
  const channels = rgb(accent).split(", ").map(Number);
  const base = [16, 19, 28];
  const material = base
    .map((channel, i) => Math.round(channel + ((channels[i] - channel) * tint) / 100))
    .join(", ");
  return `
${SCOPE} {
  --ff-accent: ${accent};
  --ff-accent-rgb: ${rgb(accent)};
  --ff-tint: ${settings.tint / 100};
  --ff-glass-alpha: ${alpha};
  --ff-glass-rgb: ${material};
  --ff-glass: linear-gradient(155deg,rgba(255,255,255,.095),rgba(255,255,255,.025) 55%,transparent), rgba(var(--ff-glass-rgb), var(--ff-glass-alpha));
  --ff-glass-solid: rgb(var(--ff-glass-rgb));
  --ff-border: rgba(var(--ff-accent-rgb), 0.26);
  --ff-saturation: ${settings.reducedEffects ? 1 : 1.16};
  --ff-radius: ${settings.radius}px;
  --ff-blur: ${settings.reducedEffects ? 0 : settings.blur}px;
  --ff-transition: ${settings.reducedEffects ? 0 : settings.animation}ms;
  --ff-gap: ${settings.carouselGap}px;
  --ff-scale: ${settings.focusScale / 100};
  --ff-card-size: ${settings.carouselSize / 100};
  --ff-toast-scale: ${settings.notificationSize / 100};
  --ff-toast-opacity: ${settings.notificationOpacity / 100};
  --ff-text: #f5f5f8;
  --ff-muted: color-mix(in srgb,#d4d5dc 86%,var(--ff-accent));
  --ff-focus-fill: color-mix(in srgb,var(--ff-accent) 54%,white);
  --ff-focus-text: #161924;
  --ff-settings-fill: linear-gradient(150deg,color-mix(in srgb,var(--ff-glass-solid),var(--ff-accent) 7%),var(--ff-glass-solid));
}
`;
}

function scoped(selectors: RoleSelectors, roles: Role[], body: string, prefix = SCOPE): string {
  const list = roles
    .map((role) => roleSelector(selectors, role))
    .filter(Boolean)
    .join(",");
  return list ? `${prefix} :is(${list}) { ${body} }\n` : "";
}

/** Build CSS only from validated, discovered selectors and constant rule bodies. */
export function nativeCss(
  settings: Settings,
  selectors: RoleSelectors,
  logo = "",
  frost: FrostPolicy = "native-surfaces",
): string {
  let css = "";
  const add = (roles: Role[], body: string): void => {
    css += scoped(selectors, roles, body);
  };
  add(
    ["header", "footer"],
    `background:linear-gradient(100deg,rgba(var(--ff-accent-rgb),.09),transparent),rgba(var(--ff-glass-rgb),calc(var(--ff-glass-alpha)*.73)) !important; backdrop-filter: ${frost === "native-surfaces" ? nativeBlur(settings) : panelBlur(frost)} !important; color: var(--ff-text); border-color:var(--ff-border);`,
  );
  add(
    ["focus"],
    "border-color: var(--ff-accent) !important; box-shadow: 0 0 0 2px var(--ff-accent), 0 0 16px rgba(var(--ff-accent-rgb),.24) !important;",
  );
  const select = (role: Role) => {
    const value = roleSelector(selectors, role);
    return value ? `:is(${value})` : "";
  };
  const header = select("header");
  // The native header ::before is its own backdrop. Keep the wordmark separate.
  if (header)
    css += `${SCOPE} ${header}::before{background:transparent!important;backdrop-filter:none!important;}`;
  if (settings.branding && header && logo) {
    // The actual native header is shared by Home, Search and the browser.
    // In addition to the positive route allowlist, fail closed if an address
    // bar or search field is mounted (including during a route transition).
    const busy = [
      select("headerBrowser"),
      "input:not([type=hidden]):not([hidden])",
      "textarea:not([hidden])",
      "[role=searchbox]",
      "[contenteditable=true]",
    ]
      .filter(Boolean)
      .join(",");
    const scrim = select("sideMenuScrim"),
      visible = select("sideMenuVisible");
    // With a side menu open, show its own wordmark rather than duplicating
    // the header wordmark above the sidebar.
    const unobstructed = scrim && visible ? `:not(:has(${scrim}${visible}))` : "";
    const headerBrand = `${SCOPE}[data-ff-window="main"][data-ff-branding]${unobstructed} #header.GamepadMode${header}:not(:has(${busy}))`;
    css += `${headerBrand}::after {content:"";position:absolute;left:1.35vw;top:0;height:100%;width:clamp(100px,12vw,160px);z-index:1;background-color:transparent;background-image:url(${JSON.stringify(logo)});background-repeat:no-repeat;background-position:left center;background-size:contain;pointer-events:none;filter:none;opacity:1;}`;
  }
  if (settings.branding && logo) {
    const nav = select("steamNavColumn"),
      collapsed = select("steamNavCollapsed"),
      vr = select("steamNavVR");
    if (nav && collapsed && vr)
      css += `${SCOPE} ${nav}[role=menu]:not(${collapsed},${vr})::before{content:"";flex:0 1 clamp(30px,6vh,52px);min-height:0;width:80%;margin:0 auto 12px;background:transparent url(${JSON.stringify(logo)}) center/contain no-repeat;pointer-events:none;}`;
  }
  const home = "[data-ff-native-home]",
    feed = select("homeFeed"),
    card = select("nativeCard");
  if (settings.home && select("homeRoot")) {
    const root = `${SCOPE} ${home}`;
    css += `${root} img[data-ff-home-return-art]{content:var(--ff-home-return-art)!important;}
    ${root} [data-ff-home-return-still]{transition:none!important;animation-duration:0s!important;animation-delay:0s!important;}
    ${root} img[data-ff-home-return-outgoing]{visibility:hidden!important;opacity:0!important;transition:none!important;}`;
    const scroll = select("homeScroll"),
      host = select("homeRecentHost"),
      recent = select("recent");
    if (scroll && host && recent && feed) {
      const recentArea = `${root} > ${scroll} > ${host} ${recent}`;
      const tabs = `${root} > ${scroll} > ${feed}`;
      if (settings.feed === "hidden") {
        // Preserve Alpha 8's Hidden geometry and native focus behavior.
        css += `${recentArea}{height:calc(100vh - var(--basicui-footer-height,40px))!important;box-sizing:border-box;}`;
        css += `${tabs}{display:none!important;}`;
      } else {
        // Keep Steam's Big Art height and native overlapping tab header.
        // Its feed begins 45px before the recent section ends. Reserve just
        // enough room for a chevron above those tabs and below the game labels.
        // Lower the carousel by 24 native CSS pixels without moving the feed or caret.
        css += `${recentArea}{padding-bottom:24px!important;}
        ${recentArea}::after{content:"";position:absolute;z-index:3;bottom:48px;left:calc(50% - 5px);width:10px;height:10px;transform:rotate(45deg);border-right:2px solid var(--ff-text);border-bottom:2px solid var(--ff-text);opacity:.75;pointer-events:none;}`;
        // Keep feed art clear of the translucent footer while resting on Home.
        // Steam removes this offset itself when the focused tab scrolls into view.
        const panel = select("homeTabsPanel"),
          scrolled = select("homeTabsScrolled"),
          contents = select("homeTabContents");
        if (settings.feed === "page" && panel && scrolled && contents)
          css += `${tabs} ${panel}:not(${scrolled}) ${contents}{padding-top:calc(58px + var(--basicui-footer-height,40px))!important;}`;
        if (!settings.reducedEffects)
          css += `@media(prefers-reduced-motion:no-preference){@keyframes ffCaret{0%,100%{transform:translateY(-3px) rotate(45deg);opacity:.65}50%{transform:translateY(1px) rotate(45deg);opacity:1}}${recentArea}::after{animation:ffCaret 1.8s ease-in-out infinite;}}`;
      }
      // The lowered visible-feed row needs a little more artwork at its base.
      // Preserve the already accepted Hidden-mode fade.
      const hero = select("homeHero");
      if (hero && settings.feed !== "hidden")
        css += `${recentArea} > ${hero}{mask-image:linear-gradient(#000000d9 0%,#000 25% 86%,#0000 100%)!important;-webkit-mask-image:linear-gradient(#000000d9 0%,#000 25% 86%,#0000 100%)!important;}`;
    }
    if (card) {
      const media = `${root} ${card}:not(:has(${card}))`;
      const face = `${media} > div:first-child:not(:only-child)`;
      const focused = `:is(:focus-within,.gpfocus,.gpfocuswithin,:has(.gpfocus))`;
      const active = `${media}${focused} > div:first-child:not(:only-child)`;
      css += `${face}{position:relative;isolation:isolate;margin-inline:min(var(--ff-gap),12%)!important;border-radius:calc(var(--ff-radius)*.55);transition:scale var(--ff-transition) ease;transform-origin:center bottom;scale:${1 / (settings.focusScale / 100)};}
      ${face} img {border-radius:inherit;}
      ${active}{scale:1;z-index:3;}
      ${media} > div:nth-child(2){padding-inline-start:8px;box-sizing:border-box;}
      ${root} ${card}${focused}{z-index:3;}`;
      const ring = select("homeFocusRing"),
        carousel = select("nativeCarousel");
      // Steam's focus ring is a measured sibling outside the carousel tree.
      // A focused descendant of the actual recent-games carousel is the guard;
      // unrelated ancestor focus markers must not suppress its theme.
      if (ring && carousel) {
        const homeRing = `${SCOPE}:has(${home} ${carousel}:is(.gpfocus,.gpfocuswithin),${home} ${carousel} .gpfocus):not(:has(.BasicUIContextMenu)) ${ring}`;
        css += `${homeRing}{outline:2px solid var(--ff-accent)!important;outline-offset:2px!important;box-shadow:0 0 8px rgba(var(--ff-accent-rgb),.24)!important;border-radius:calc(var(--ff-radius)*.55)!important;animation:none!important;}`;
        if (!settings.reducedEffects)
          css += `@media(prefers-reduced-motion:no-preference){@keyframes ffHomeRingPulse{0%,100%{opacity:.82}50%{opacity:1}}${homeRing}{animation:ffHomeRingPulse 1.65s ease-in-out infinite!important;}}`;
      }
      const layer =
        'content:"";position:absolute;inset:0;pointer-events:none;z-index:2;border-radius:inherit;';
      if (settings.reflection)
        css += `${face}::before{${layer}background:linear-gradient(145deg,#fff1,rgba(255,255,255,.025) 33%,transparent 33.4%);}`;
      if (settings.shine && !settings.reducedEffects)
        css += `@media(prefers-reduced-motion:no-preference){
        @keyframes ffSweep{from{background-position:110% 0}to{background-position:-10% 0}}
        ${active}::after{${layer}background:linear-gradient(112deg,transparent 42%,#fff4 50%,transparent 58%) 0 0/300% 100% no-repeat;animation:ffSweep 360ms ease-out both;}
      }`;
    }
  }
  const selected = select("selectedTab");
  if (settings.home && home && feed && selected)
    css += `${SCOPE} ${home} ${feed} ${selected}{background:transparent!important;color:var(--ff-accent)!important;box-shadow:none!important;}`;
  css += artRouteCss(settings, selectors);
  css += sharedHeroCss(settings, selectors);
  css += detailAndLaunchCss(settings, selectors, frost);
  css += buttonCss(settings, selectors);
  css += sideMenuCss(settings, selectors, frost);
  if (settings.library) {
    add(["libraryRoot"], "background:var(--ff-settings-fill) !important;");
    add(
      ["libraryCover"],
      "border-radius: calc(var(--ff-radius) * .65) !important; overflow: hidden;",
    );
    add(
      ["tabs"],
      `background: rgba(var(--ff-glass-rgb),.62) !important; backdrop-filter: ${panelBlur(frost)}; border-radius: var(--ff-radius);`,
    );
    if (select("libraryRoot")) {
      // Steam creates this pseudo-element only for its native scrolled/
      // pinned tab header. Reuse it instead of blurring both wrapper and row.
      const tabHeader = select("homeTabsHeader");
      if (frost === "native-surfaces" && tabHeader)
        css += `${SCOPE} ${select("libraryRoot")} ${tabHeader}::before{backdrop-filter:${nativeBlur(settings)};}\n`;
      css += scoped(selectors, ["selectedTab"], accent, SCOPE + " " + select("libraryRoot"));
    }
  }
  if (settings.qam) {
    add(["qam"], panelGlass(frost));
    add(["qamSection"], "border-radius: calc(var(--ff-radius) * .8);");
    if (select("qam")) css += scoped(selectors, ["qamTab"], accent, SCOPE + " " + select("qam"));
  }
  if (settings.menus) {
    // ModalPosition is a viewport-sized layout wrapper, not a dialog card.
    // Steam can mount the incoming wrapper before marking it active and
    // retain the outgoing wrapper while animating. Never paint these hosts,
    // even if Steam exposes them through the semantic dialog fallback.
    const modalHosts = [".FullModalOverlay", ".ModalOverlayContent", select("powerModalPosition")]
      .filter(Boolean)
      .join(",");
    const panels = (["steamMenu", "context", "dialog", "power"] as const)
      .map((role) => roleSelector(selectors, role))
      .filter(Boolean)
      .join(",");
    // Zero-specificity exclusion preserves the existing native panel cascade.
    const notModalHost = `:not(:where(${modalHosts}))`;
    if (panels) css += `${SCOPE} :is(${panels})${notModalHost} { ${panelGlass(frost)} }\n`;
    add(["menuItem", "contextItem"], "border-radius: calc(var(--ff-radius) * .65) !important;");
    add(["friend", "browserShell"], panelGlass(frost));
    const overlay = select("overlay");
    // The dedicated modal backdrop rules own the native modal host/scrim.
    if (overlay)
      css += `${SCOPE} ${overlay}${notModalHost} { background-color: rgba(var(--ff-glass-rgb),.26) !important; }\n`;
  }
  if (settings.settings) {
    add(
      ["settingsRoot", "searchRoot"],
      "background:var(--ff-settings-fill) !important; color: var(--ff-text);",
    );
    const settingsPage = [select("settingsRoot"), select("settingsPagedRoot")]
      .filter(Boolean)
      .join(",");
    if (settingsPage) {
      const parent = `${SCOPE} :is(${settingsPage})`;
      css += `${parent}{background:var(--ff-glass-solid)!important;border-radius:0!important;box-shadow:none!important;}`;
      css += scoped(
        selectors,
        ["settingsColumns"],
        "background:transparent!important;box-shadow:none!important;border-color:transparent!important;border-radius:0!important;",
        parent,
      );
      css += scoped(
        selectors,
        ["field"],
        "background:transparent!important;border-radius:0!important;border-color:transparent!important;box-shadow:none!important;",
        parent,
      );
      const item = select("settingsNavItem"),
        active = select("settingsNavActive"),
        field = select("field");
      if (item && active)
        css += `${parent} ${item}${active}{background:rgba(var(--ff-accent-rgb),.13)!important;color:var(--ff-text)!important;box-shadow:inset 2px 0 var(--ff-accent)!important;}`;
      if (item)
        css += `${parent} ${item}:is(.gpfocus,:focus-visible){background:rgba(var(--ff-accent-rgb),.25)!important;color:var(--ff-text)!important;box-shadow:inset 2px 0 var(--ff-accent)!important;}`;
      css += `${parent} :is(.DialogContent,.DialogBody,.DialogContent_InnerWidth,.DialogControlsSection,.DialogHeader){background:transparent!important;box-shadow:none!important;border-color:transparent!important;border-radius:0!important;}
      ${parent} :is(${select("settingsColumns") || ":not(*)"})::before,${parent} :is(${select("settingsColumns") || ":not(*)"})::after{background:transparent!important;box-shadow:none!important;}`;
      if (field)
        css += `${parent} ${field}:is(.gpfocus,:focus-visible){background:rgba(var(--ff-accent-rgb),.13)!important;}${parent} ${field}::after{background-color:transparent!important;}`;
    }
    add(["search"], soft);
    add(["toggle"], "border-radius: 99px !important;");
    add(["slider"], "background: var(--ff-accent) !important;");
    add(
      ["downloads"],
      "background-color:rgba(var(--ff-accent-rgb),.08) !important; color:var(--ff-text);",
    );
    add(["controller"], panelGlass(frost));
  }
  const panels = [
    ...(settings.menus ? [select("steamMenu"), select("context"), select("dialog")] : []),
    ...(settings.qam ? [select("qam")] : []),
  ].filter(Boolean);
  if (panels.length) {
    const panel = `${SCOPE} :is(${panels.join(",")})`;
    css += `${panel}{background:linear-gradient(145deg,rgba(var(--ff-accent-rgb),.12),transparent 70%),var(--ff-glass)!important;}
    ${panel} :is(.DialogDropDown,.DialogButton:not(.Primary,.Destructive),[role=combobox]):not(:disabled,[aria-disabled=true],.Disabled):not(.gpfocus,:focus){
      background:rgba(var(--ff-accent-rgb),.2)!important;color:var(--ff-text)!important;
    }
    ${panel} :is(.DialogDropDown,[role=combobox],[role=menuitem]):is(.gpfocus,:focus){
      background:color-mix(in srgb,var(--ff-accent) 58%,white)!important;color:var(--ff-focus-text)!important;
    }`;
  }
  if (settings.qam) {
    const qamRoot = [
      select("qam"),
      '[data-ff-window="qam"] #browserview_target',
      '[data-ff-window="qam"] body',
    ]
      .filter(Boolean)
      .join(",");
    const qam = `${SCOPE} :is(${qamRoot})`;
    // Text buttons remain readable full-width rectangles with zero-radius corners.
    // Icon-only rail controls are genuinely square (equal width and height).
    const controls =
      ":is(button,.DialogButton,.DialogDropDown,[role=button],[role=combobox]):not([role=switch])";
    css += `${qam} ${controls}${controls},${qam} ${controls}${controls}::before,${qam} ${controls}${controls}::after{border-radius:0!important;}
    ${qam} :is(.DialogContent,.DialogBody){background:transparent!important;}
    ${qam} ${controls}:has(>svg:only-child){width:36px!important;height:36px!important;min-width:36px!important;min-height:36px!important;padding:6px!important;box-sizing:border-box!important;}
    ${SCOPE}[data-ff-window="qam"] ${controls}${controls}{border-radius:0!important;}`;
    const title = select("qamTitle");
    if (title) {
      // Decky uses the same native Title class as Steam, but adds a flex
      // wrapper and taller icon buttons. Use one header profile for both;
      // preserve its native sticky/scroll positioning and custom title content.
      const header = `${qam} ${title}`;
      css += `\n${header}{display:flex!important;align-items:center!important;box-sizing:border-box!important;min-height:44px!important;height:auto!important;padding:4px 16px!important;gap:8px;flex-shrink:0!important;background:color-mix(in srgb,var(--ff-glass-solid) 92%,var(--ff-accent) 8%)!important;color:var(--ff-text)!important;box-shadow:0 4px 10px rgba(0,0,0,.20)!important;}`;
      // Decky's native SVGs ship with inline negative margins. Center the
      // two top-level buttons, back button, and custom QAM header icons.
      const headerButtons = `${header} > button:has(>svg:only-child)`;
      css += `${headerButtons}{display:grid!important;place-items:center!important;padding:0!important;flex:0 0 36px!important;}
      ${headerButtons} > svg{margin:0!important;display:block!important;flex:none!important;}`;
    }
    const tab = select("qamIconTab");
    if (tab)
      css += `${qam} ${tab},${SCOPE}[data-ff-window="qam"] ${tab}{width:48px!important;height:48px!important;min-height:48px!important;max-height:48px!important;flex:0 0 48px!important;border-radius:0!important;transform:none!important;}`;
  }
  if (settings.menus) {
    const separator = select("contextSeparator");
    const context = select("context");
    const contextItem = select("contextItem");
    const contextFocus = select("contextFocus");
    const tone = select("contextTone");
    const menuScopes = [".BasicUIContextMenu", context, ".DialogDropDownMenu"]
      .filter(Boolean)
      .join(",");
    const menu = `${SCOPE} :is(${menuScopes})`;
    if (separator)
      css += `${menu} ${separator},${SCOPE} #MainNavMenu-Rest ${separator}{background:rgba(var(--ff-accent-rgb),.28)!important;border-color:rgba(var(--ff-accent-rgb),.28)!important;height:1px!important;min-height:1px!important;}`;
    css += `${menu} :is(hr,[role=separator]){background:rgba(var(--ff-accent-rgb),.28)!important;border:0!important;height:1px!important;min-height:1px!important;}`;
    if (contextItem && contextFocus) {
      const semantic = [
        tone,
        ".Destructive",
        ".Positive",
        ".Emphasis",
        ".Stop",
        ".Cancel",
        ".Play",
        ".Launch",
        ".Resume",
        ".Download",
        ".Update",
        ".Install",
        ".Stream",
        ".Connect",
        ".Pause",
      ]
        .filter(Boolean)
        .join(",");
      css += `${menu} ${contextItem}:is(${contextFocus},.gpfocus,:focus-visible):not(${semantic}){background:var(--ff-focus-fill)!important;color:var(--ff-focus-text)!important;}`;
    }
    css += `${SCOPE} .BasicUI .DialogContent.GenericConfirmDialog,${SCOPE} .BasicUI .DialogDropDownMenu {background:var(--ff-glass-solid)!important; border-color:var(--ff-border)!important;}`;
  }
  css += modalBackdropCss(settings, selectors, frost);
  css += powerMenuCss(settings, selectors, frost);
  css += gameContextMenuCss(settings, selectors, frost);
  if (settings.settings && select("settingsPagedRoot")) {
    css += `${SCOPE} ${select("settingsPagedRoot")}${select("settingsPagedRoot")}{background:var(--ff-glass-solid)!important;border:0!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important;}`;
  }
  if (settings.keyboard) {
    add(["keyboard"], panelGlass(frost));
    add(["keyboardKey"], soft);
  }
  if (settings.notifications) {
    const toastMaterial = panelGlass(frost) + "opacity: var(--ff-toast-opacity);";
    add(["toast"], toastMaterial);
    const frame = select("toastFrame");
    if (frame) {
      // Steam animates the frame's direct child. Paint that card, not the
      // stationary frame: one material and opacity, with native sizing/timing.
      const alert = `${SCOPE} ${frame}[role="alert"]`;
      const card = `${alert} > *`;
      // Keep opacity on the frame so the native child's fade-out still works.
      css += `${alert} { opacity:var(--ff-toast-opacity); }\n`;
      css += `${card} { ${panelGlass(frost)} opacity:1; border-radius:calc(var(--ff-radius)*.75) !important; }\n`;
      const title = select("toastTitle");
      const body = select("toastBody");
      if (title)
        css += `${card} ${title} { color:var(--ff-text) !important; font-weight:600 !important; }\n`;
      if (body) css += `${card} ${body} { color:var(--ff-muted) !important; }\n`;
    }
    if (settings.notificationPosition !== "steam") {
      const [vertical, horizontal] = settings.notificationPosition.split("-");
      const isCenter = horizontal === "center";
      const position = `position:fixed !important; top:${vertical === "top" ? "max(5vh, calc(var(--basicui-header-height, 40px) + 8px))" : "auto"} !important; bottom:${vertical === "bottom" ? "5vh" : "auto"} !important; left:${isCenter ? "50%" : horizontal === "left" ? "4vw" : "auto"} !important; right:${horizontal === "right" ? "4vw" : "auto"} !important; translate:${isCenter ? "-50% 0" : "none"} !important; scale:var(--ff-toast-scale); transform-origin:${horizontal} ${vertical}; z-index:999;`;
      css += scoped(selectors, ["toastHost"], position + "margin-inline:0 !important;");
      // Retain native timing, controls, and notifications history.
      css += `${SCOPE} [data-ff-toast-host] { ${position} }\n`;
    }
  }
  return css;
}

/** The coarse window refresh still resolves roles every time, but an
 * unchanged settings/selector snapshot does not need to regenerate the CSS.
 * A value-based key also covers late native mapping changes and identical
 * settings snapshots produced by preference reloads. */
export class ThemeCssCache {
  private cached?: {
    settingsKey: string;
    rolesKey: string;
    logo: string;
    frost: FrostPolicy;
    css: string;
  };

  get(
    settings: Settings,
    selectors: RoleSelectors,
    logo = "",
    frost: FrostPolicy = "native-surfaces",
  ): string {
    const settingsKey = JSON.stringify(settings);
    const rolesKey = JSON.stringify(selectors);
    const previous = this.cached;
    if (
      previous &&
      previous.settingsKey === settingsKey &&
      previous.rolesKey === rolesKey &&
      previous.logo === logo &&
      previous.frost === frost
    )
      return previous.css;
    const css = tokensCss(settings) + nativeCss(settings, selectors, logo, frost);
    this.cached = { settingsKey, rolesKey, logo, frost, css };
    return css;
  }

  clear(): void {
    this.cached = undefined;
  }
}
