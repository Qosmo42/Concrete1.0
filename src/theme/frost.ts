import type { Settings } from "../settings";
import { roleSelector, type Role, type RoleSelectors } from "./discovery";

/**
 * Experimental alternative to live backdrop sampling. Filter the native page
 * once, only while a recognized overlay is open. Never filter the shell, the
 * overlay itself, its BrowserView, or a running game. No layout or DOM changes.
 */
export function contentFrostCss(settings: Settings, roles: RoleSelectors): string {
  if (!settings.enabled || settings.reducedEffects || !settings.blur) return "";
  const q = (role: Role) => {
    const selectors = roleSelector(roles, role);
    return selectors ? `:is(${selectors})` : "";
  };
  const content = q("content");
  const pages = [q("homeRoot"), q("detailScroll"), q("libraryRoot")].filter(Boolean).join(",");
  if (!content || !pages) return "";

  const scope = 'html[data-frosted-fluorite][data-ff-window="main"]';
  const scrim = q("sideMenuScrim"),
    blur = q("sideMenuBlur"),
    visible = q("sideMenuVisible"),
    position = q("powerModalPosition");
  const overlay = ".FullModalOverlay.GamepadMode";
  const active = ".ModalOverlayContent.active:not(.ModalOverlayBackground)";
  const context = ".BasicUIContextMenu";
  const modalMarkers = [
    context,
    ".DialogContent.GenericConfirmDialog",
    ".DialogContent[role=dialog]",
    position,
  ]
    .filter(Boolean)
    .join(",");
  const modalMatches = [
    `${overlay} > ${active} :is(${modalMarkers})`,
    ...(position ? [`${overlay} > ${active}${position}`] : []),
  ];
  const settingsRoots = [q("settingsRoot"), q("settingsPagedRoot")].filter(Boolean).join(",");
  const settingsGuard = settingsRoots
    ? `:not(:has(${overlay} > ${active} :is(${settingsRoots}),${overlay} > ${active}:is(${settingsRoots})))`
    : "";

  // Verified native Steam host has #Main containing routed content, with
  // the menu manager outside it. A changed client structure fails closed.
  // Exclude any nested menu rather than risk blurring its controls.
  const target = `#Main${content}:has(:is(${pages})):not(:has(${context},${overlay},${scrim || ":not(*)"}))`;
  const triggers: string[] = [];
  if ((settings.menus || settings.qam) && scrim && blur && visible)
    triggers.push(`${scope}:has(${scrim}${blur}${visible}) ${target}`);
  if (settings.menus) {
    triggers.push(`${scope}:has(${context})${settingsGuard} ${target}`);
    triggers.push(`${scope}:has(${modalMatches.join(",")})${settingsGuard} ${target}`);
  }
  if (!triggers.length) return "";
  // Do not animate a filter, retain a layer with will-change, or leave a
  // zero-radius filter on the page after closing a menu.
  return `\n${triggers.join(",\n")}{filter:blur(var(--ff-blur)) saturate(var(--ff-saturation))!important;}\n`;
}
