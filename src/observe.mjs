// Turns the page into what the agent sees: text, numbered interactive elements and automatic measurements.
// The measurements (axe contrast, target sizes, overflow, labels…) are always saved for the report; the agent is only
// told about the ones a person would notice, or that their profile would make them pay attention to (e.g. tremor → small targets).
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let axeSource = null;
const getAxe = () => (axeSource ??= fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));

export function attachListeners(page, bucket) {
  page.on("console", (m) => { if (m.type() === "error") bucket.console.push(m.text().slice(0, 220)); });
  page.on("pageerror", (e) => bucket.pageErrors.push(String(e).slice(0, 220)));
  page.on("response", (r) => { if (r.status() >= 400) bucket.failed.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  page.on("requestfailed", (r) => { const f = r.failure()?.errorText ?? ""; if (!/BLOCKED_BY_CLIENT|ERR_ABORTED/.test(f)) bucket.failed.push(`FALLO ${new URL(r.url()).pathname} ${f}`); });
}
export const newBucket = () => ({ console: [], pageErrors: [], failed: [] });

export async function observe(page, { agent, bucket, runAxe, kinds, maxText = 2600, maxEls = 45 }) {
  const mode = agent.a11y?.mode ?? "none";
  const data = await page.evaluate(({ maxText, maxEls, kinds }) => {
    const txt = (s) => (s || "").replace(/\s+/g, " ").trim();
    const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0"; };
    const nameOf = (el) => {
      const al = el.getAttribute("aria-label"); if (al) return txt(al);
      const lb = el.getAttribute("aria-labelledby");
      if (lb) { const t = txt(lb.split(/\s+/).map((id) => document.getElementById(id)?.textContent || "").join(" ")); if (t) return t; }
      if (el.labels && el.labels.length) return txt([...el.labels].map((l) => l.textContent).join(" "));
      const t = txt(el.innerText || el.textContent); if (t) return t.slice(0, 90);
      const img = el.querySelector("img[alt]"); if (img && txt(img.alt)) return txt(img.alt);
      const svgT = el.querySelector("svg title"); if (svgT) return txt(svgT.textContent);
      return txt(el.getAttribute("title"));
    };
    const kindOf = (el) => {
      const role = el.getAttribute("role"); const tag = el.tagName.toLowerCase();
      if (tag === "a") return kinds.link;
      if (tag === "button" || role === "button") return kinds.button;
      if (tag === "select") return kinds.select;
      if (tag === "textarea") return kinds.textarea;
      if (tag === "input") { const t = (el.type || "text").toLowerCase(); return t === "checkbox" ? kinds.checkbox : t === "radio" ? kinds.radio : t === "submit" || t === "button" ? kinds.button : t === "password" ? kinds.password : t === "email" ? kinds.email : kinds.text; }
      if (role === "tab") return kinds.tab; if (tag === "summary") return kinds.summary;
      return role || tag;
    };
    const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[tabindex]:not([tabindex="-1"])';
    document.querySelectorAll("[data-farm]").forEach((e) => e.removeAttribute("data-farm"));
    const all = [...document.querySelectorAll(sel)].filter(vis);
    const vh = innerHeight;
    const list = all.map((el, i) => { const r = el.getBoundingClientRect(); return { el, i, off: r.bottom < 0 || r.top > vh, w: Math.round(r.width), h: Math.round(r.height) }; });
    const chosen = [...list].sort((a, b) => Number(a.off) - Number(b.off) || a.i - b.i).slice(0, maxEls).sort((a, b) => a.i - b.i);
    const elements = chosen.map((c, n) => {
      const el = c.el; el.setAttribute("data-farm", String(n + 1));
      const name = nameOf(el);
      const o = { ref: n + 1, kind: kindOf(el), name, w: c.w, h: c.h, off: c.off };
      if (el.tagName === "A") { try { const u = new URL(el.href, location.href); o.href = /^https?:$/.test(u.protocol) ? (u.origin === location.origin ? u.pathname + u.search + u.hash : u.origin) : u.protocol + (u.pathname || "").slice(0, 60).replace(/^(mailto:|tel:)?/, ""); } catch {} }
      if (el.placeholder) o.placeholder = txt(el.placeholder);
      if (el.disabled) o.disabled = true;
      if ("checked" in el && el.type !== "submit" && el.checked) o.checked = true;
      if (el.value && /^(text|email|search|tel|url|number)$/.test(el.type || "") ) o.value = el.value.slice(0, 40);
      if (el.tagName === "SELECT") o.options = [...el.options].slice(0, 8).map((x) => txt(x.text));
      if (el.getAttribute("aria-expanded")) o.expanded = el.getAttribute("aria-expanded");
      return o;
    });
    const bodyText = txt(document.body.innerText);
    const text = bodyText.length > maxText ? bodyText.slice(0, maxText * 0.7) + " […] " + bodyText.slice(-maxText * 0.3) : bodyText;
    const headings = [...document.querySelectorAll("h1,h2,h3")].filter(vis).slice(0, 12).map((h) => h.tagName + ": " + txt(h.textContent).slice(0, 70));
    const fields = [...document.querySelectorAll("input:not([type=hidden]):not([type=submit]),select,textarea")].filter(vis);
    const unlabeled = fields.filter((f) => !nameOf(f) || (!f.getAttribute("aria-label") && !f.labels?.length && !f.getAttribute("aria-labelledby")));
    const small = all.filter((el) => { const r = el.getBoundingClientRect(); return Math.min(r.width, r.height) < 24; }).length;
    const small44 = all.filter((el) => { const r = el.getBoundingClientRect(); return Math.min(r.width, r.height) < 44; }).length;
    let tiny = 0; const walker = [...document.querySelectorAll("p,span,a,li,label,button,small,td")].slice(0, 500);
    for (const e of walker) { if (vis(e) && txt(e.textContent) && parseFloat(getComputedStyle(e).fontSize) < 12) tiny++; }
    const ae = document.activeElement;
    let focus = null;
    if (ae && ae !== document.body) {
      const cs = getComputedStyle(ae);
      focus = { desc: `${kindOf(ae)} «${nameOf(ae).slice(0, 60)}»`, ring: (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== "none" };
    }
    // Look and feel, in numbers (the agents read text, not pixels): enough to judge consistency and density of the components.
    const design = (() => {
      const vis2 = [...document.querySelectorAll("body *")].filter(vis).slice(0, 700);
      const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < vh; };
      const fonts = new Set(), sizes = new Set();
      for (const e of vis2) { if (!txt(e.textContent)) continue; const cs = getComputedStyle(e); fonts.add(cs.fontFamily.split(",")[0].replace(/["']/g, "").trim()); sizes.add(Math.round(parseFloat(cs.fontSize))); }
      const looksButton = (e) => { const cs = getComputedStyle(e); return e.tagName === "BUTTON" || e.getAttribute("role") === "button" || (e.tagName === "INPUT" && /^(submit|button)$/.test(e.type)) || (e.tagName === "A" && cs.backgroundColor !== "rgba(0, 0, 0, 0)" && parseFloat(cs.paddingLeft) >= 8); };
      const btns = all.filter(looksButton);
      const styles = new Set(btns.map((b) => { const cs = getComputedStyle(b); return [cs.backgroundColor, cs.color, cs.borderRadius, Math.round(parseFloat(cs.fontSize))].join("|"); }));
      const above = vis2.filter(inView);
      const words = txt(above.filter((e) => !e.children.length).map((e) => e.textContent).join(" ")).split(" ").filter(Boolean).length;
      return { fonts: fonts.size, sizes: sizes.size, buttons: btns.length, buttonStyles: styles.size, ctasAbove: btns.filter(inView).length, fieldsAbove: fields.filter(inView).length, wordsAbove: words, imgs: [...document.images].filter(vis).length };
    })();
    const facts = {
      design,
      title: document.title, lang: document.documentElement.lang, h1: [...document.querySelectorAll("h1")].filter(vis).length,
      overflowX: document.documentElement.scrollWidth > innerWidth + 2, innerWidth, scrollY: Math.round(scrollY), scrollH: document.documentElement.scrollHeight, vh,
      imgsNoAlt: [...document.images].filter((i) => vis(i) && !i.hasAttribute("alt")).length,
      unlabeledFields: unlabeled.length, unnamedControls: elements.filter((e) => !e.name && !e.placeholder).length,
      smallTargets: small, smallTargets44: small44, tinyText: tiny, focus,
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, controls: all.length,
    };
    return { elements, text, headings, facts, url: location.href };
  }, { maxText, maxEls, kinds });

  let aria = null;
  if (mode === "screenreader") aria = (await page.locator("body").ariaSnapshot().catch(() => "")).slice(0, 3800);

  let axe = null;
  if (runAxe) {
    try {
      await page.evaluate(getAxe());
      const r = await page.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] }, resultTypes: ["violations"] }));
      axe = r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(" ").slice(0, 100) }));
    } catch (e) { axe = [{ id: "axe-error", impact: "minor", help: String(e).slice(0, 100), nodes: 0 }]; }
  }

  const loaded = { console: [...bucket.console], pageErrors: [...bucket.pageErrors], failed: [...new Set(bucket.failed)] };
  bucket.console.length = 0; bucket.pageErrors.length = 0; bucket.failed.length = 0;
  return { ...data, aria, axe, ...loaded };
}

/** The screen as we present it to the agent, in the language of the project's text pack `T`. */
export function renderForAgent(obs, agent, { loadMs, T, showMeasures = true }) {
  const S = T.screen;
  const mode = agent.a11y?.mode ?? "none";
  const lines = [];
  lines.push(`${S.url}: ${obs.url}`, `${S.tabTitle}: ${obs.facts.title || S.noTitle} · ${S.declaredLang}: ${obs.facts.lang || S.none} · ${S.loadedIn((loadMs / 1000).toFixed(1))}`);
  lines.push(S.window(obs.facts.innerWidth, obs.facts.scrollY, Math.max(0, obs.facts.scrollH - obs.facts.vh)));
  if (obs.facts.design && S.look) lines.push(S.look(obs.facts.design));
  if (mode === "screenreader") {
    lines.push("", S.reader, obs.aria || S.empty);
  } else {
    if (obs.headings.length) lines.push("", S.headings, ...obs.headings.map((h) => "  " + h));
    lines.push("", S.text, obs.text || S.noText);
  }
  lines.push("", S.interact);
  for (const e of obs.elements) {
    const bits = [`[${e.ref}] ${e.kind}`, e.name ? `«${e.name}»` : S.noName];
    if (e.placeholder) bits.push(S.help(e.placeholder));
    if (e.href) bits.push(`→ ${e.href}`);
    if (e.value) bits.push(S.value(e.value));
    if (e.options) bits.push(S.options(e.options.join(" | ")));
    if (e.checked) bits.push(S.checked);
    if (e.disabled) bits.push(S.disabled);
    if (e.expanded) bits.push(S.expanded(e.expanded));
    if (mode === "motor" || (agent.device !== "desktop" && mode === "none" && Math.min(e.w, e.h) < 32)) bits.push(S.size(e.w, e.h));
    if (e.off) bits.push(S.offscreen);
    lines.push("  " + bits.join(" "));
  }
  if (!obs.elements.length) lines.push(S.nothing);
  if (mode === "keyboard" && obs.facts.focus) lines.push("", S.focus(obs.facts.focus.desc, obs.facts.focus.ring));
  if (mode === "keyboard" && !obs.facts.focus) lines.push("", S.focusNone);

  if (showMeasures) {
    const notes = [];
    if (loadMs > 3500) notes.push(S.slow((loadMs / 1000).toFixed(1)));
    if (obs.facts.overflowX) notes.push(S.overflow);
    if (obs.pageErrors.length) notes.push(S.pageError);
    if (["motor", "none"].includes(mode) && agent.device !== "desktop" && obs.facts.smallTargets44 > 8) notes.push(S.small44(obs.facts.smallTargets44));
    if (mode === "motor" && obs.facts.smallTargets > 0) notes.push(S.small24(obs.facts.smallTargets));
    if (mode === "lowvision" || mode === "lowvision400") { if (obs.facts.tinyText) notes.push(S.tiny(obs.facts.tinyText)); }
    if (["screenreader", "keyboard"].includes(mode) && obs.facts.unnamedControls) notes.push(S.unnamed(obs.facts.unnamedControls));
    if (mode === "screenreader" && obs.facts.imgsNoAlt) notes.push(S.noAlt(obs.facts.imgsNoAlt));
    if (obs.facts.unlabeledFields) notes.push(S.unlabeled(obs.facts.unlabeledFields));
    if (obs.facts.h1 !== 1 && mode === "screenreader") notes.push(S.h1s(obs.facts.h1));
    if (agent.a11y && obs.axe?.length) notes.push(S.axe + obs.axe.slice(0, 5).map((v) => `${v.help} (${v.nodes})`).join("; "));
    if (notes.length) lines.push("", S.notice + notes.join(" · ") + ".");
  }
  return lines.join("\n");
}
