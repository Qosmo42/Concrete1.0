// Small helpers for building the screens. Every value shown passes through h() so that
// text from an imported file can never run as code.
import { COLOURS, REQUEST_TYPES, REQUEST_STATUSES, ACCOUNT_STATUSES, GRANT_STATUSES, REVIEW_DECISIONS,
  REVIEW_STATUSES, DECISIONS } from "./defaults.js?v=202612201311";
import { tableToXlsx } from "./xlsx.js?v=202612201311";
import { fmtDate, worstFlag } from "./logic.js?v=202612201311";

export function h(v) {
  return String(v ?? "").replace(/[&<>"'`]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" }[c]));
}
export const d = fmtDate;

export function bi(en, ar) {
  return `<span class="en">${h(en)}</span>${ar ? `<span class="ar" dir="rtl" lang="ar">${h(ar)}</span>` : ""}`;
}

// Colour of a value: from the lists the user can edit, then the fixed word lists.
export function colourOf(value, state) {
  if (!value) return null;
  const L = state.lists;
  const pools = [REQUEST_TYPES, REQUEST_STATUSES, ACCOUNT_STATUSES, GRANT_STATUSES, REVIEW_DECISIONS, REVIEW_STATUSES, DECISIONS,
    L.risks, L.licenses, L.reasons, L.departments];
  const comp = L.companies.find((c) => c.code === value);
  if (comp) return comp.colour;
  for (const p of pools) {
    const hit = p.find((x) => x.name === value);
    if (hit && hit.colour && hit.colour !== "None") return hit.colour;
  }
  return null;
}
export function badge(value, state, extra = "") {
  if (!value) return "";
  const c = colourOf(value, state);
  const pair = c && COLOURS[c];
  const style = pair ? ` style="background:${pair[0]};color:${pair[1]}"` : "";
  return `<span class="badge ${extra}"${style}>${h(value)}</span>`;
}

const FLAG_ICON = { error: "🔴", warn: "🟡", stale: "⏰", todo: "👉", ok: "🟢" };
export function flagDot(flags) {
  const w = worstFlag(flags);
  const title = (flags || []).map((f) => f.msg).join(" · ") || "No problems";
  return `<span class="flag flag-${w}" title="${h(title)}">${FLAG_ICON[w]}</span>`;
}
export function flagList(flags) {
  if (!flags || !flags.length) return `<div class="checks ok">✅ ${bi("No problems found", "لا توجد ملاحظات")}</div>`;
  return `<ul class="checks">${flags.map((f) => `<li class="lv-${f.level}">${FLAG_ICON[f.level]} ${h(f.msg)}</li>`).join("")}</ul>`;
}

export function options(list, selected, { blank = true, blankLabel = "" } = {}) {
  const items = list.map((x) => (typeof x === "string" ? { value: x, label: x } : x));
  const has = items.some((x) => x.value === selected);
  return (blank ? `<option value="">${h(blankLabel)}</option>` : "") +
    (!has && selected ? `<option value="${h(selected)}" selected>${h(selected)}</option>` : "") +
    items.map((x) => `<option value="${h(x.value)}"${x.value === selected ? " selected" : ""}>${h(x.label)}</option>`).join("");
}

export function field(label, ar, inner, { hint = "", cls = "" } = {}) {
  return `<label class="field ${cls}"><span class="lbl">${bi(label, ar)}</span>${inner}${hint ? `<small class="hint">${h(hint)}</small>` : ""}</label>`;
}

export function kpi(value, en, ar, tone = "", href = "") {
  const inner = `<div class="kpi-v">${h(value)}</div><div class="kpi-l">${bi(en, ar)}</div>`;
  return href ? `<a class="kpi ${tone}" href="${h(href)}">${inner}</a>` : `<div class="kpi ${tone}">${inner}</div>`;
}

// A table with search and column sorting. cols: [{key, en, ar, get(row) -> sortable value, html(row) -> cell}]
export function tableHTML(id, cols, rows, { empty = "Nothing here yet", rowHref } = {}) {
  if (!rows.length) return `<div class="empty">${h(empty)}</div>`;
  const head = cols.map((c, i) => `<th data-sort="${i}" class="${c.cls || ""}">${bi(c.en, c.ar)}</th>`).join("");
  const body = rows.map((r, i) => {
    const href = rowHref ? rowHref(r) : "";
    return `<tr data-i="${i}"${href ? ` data-href="${h(href)}" class="link"` : ""}>${cols.map((c) =>
      `<td class="${c.cls || ""}" data-v="${h(c.get ? c.get(r) : r[c.key] ?? "")}">${c.html ? c.html(r) : h(r[c.key] ?? "")}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="grid" id="${h(id)}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function bindTable(root) {
  root.querySelectorAll("table.grid").forEach((t) => {
    t.querySelectorAll("th[data-sort]").forEach((th) => th.addEventListener("click", () => {
      const i = Number(th.dataset.sort);
      const asc = th.dataset.dir !== "asc";
      t.querySelectorAll("th").forEach((x) => delete x.dataset.dir);
      th.dataset.dir = asc ? "asc" : "desc";
      const rows = [...t.tBodies[0].rows];
      rows.sort((a, b) => {
        const x = a.cells[i].dataset.v, y = b.cells[i].dataset.v;
        const nx = Number(x), ny = Number(y);
        const cmp = x !== "" && y !== "" && !isNaN(nx) && !isNaN(ny) ? nx - ny : x.localeCompare(y);
        return asc ? cmp : -cmp;
      });
      rows.forEach((r) => t.tBodies[0].appendChild(r));
    }));
    t.querySelectorAll("tr[data-href]").forEach((tr) => tr.addEventListener("click", (e) => {
      if (e.target.closest("a,button,input,select")) return;
      location.hash = tr.dataset.href;
    }));
  });
}

export function bindSearch(input, root) {
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    root.querySelectorAll("table.grid tbody tr").forEach((tr) => {
      tr.hidden = q && !tr.textContent.toLowerCase().includes(q);
    });
  });
}

export function toast(msg, tone = "") {
  const el = document.createElement("div");
  el.className = "toast " + tone;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("show"), 10);
  setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); }, 3500);
}

export function confirmBox(message, okLabel = "Yes", danger = false) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-back";
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><p>${h(message)}</p>
      <div class="actions"><button class="btn" data-x="no">Cancel</button>
      <button class="btn ${danger ? "danger" : "primary"}" data-x="yes">${h(okLabel)}</button></div></div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener("click", (e) => {
      const x = e.target.dataset.x;
      if (x) { wrap.remove(); resolve(x === "yes"); }
    });
    wrap.querySelector('[data-x="yes"]').focus();
  });
}

export function askText(message, { password = false, placeholder = "" } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-back";
    wrap.innerHTML = `<form class="modal"><p>${h(message)}</p>
      <input class="input" ${password ? 'type="password" inputmode="numeric" autocomplete="off"' : 'type="text"'} placeholder="${h(placeholder)}">
      <div class="actions"><button type="button" class="btn" data-x="no">Cancel</button><button class="btn primary">OK</button></div></form>`;
    document.body.appendChild(wrap);
    const input = wrap.querySelector("input");
    input.focus();
    wrap.querySelector('[data-x="no"]').addEventListener("click", () => { wrap.remove(); resolve(null); });
    wrap.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); wrap.remove(); resolve(input.value); });
  });
}

export function download(filename, text, type = "application/json") {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// CSV that Excel opens with Arabic intact (UTF-8 with BOM). Cells starting with = + - @ are
// prefixed with ' so Excel doesn't run them as formulas.
export function toCSV(cols, rows) {
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map((c) => cell(c.en)).join(",")];
  for (const r of rows) lines.push(cols.map((c) => cell(c.csv ? c.csv(r) : c.get ? c.get(r) : r[c.key])).join(","));
  return "\uFEFF" + lines.join("\r\n");
}

export function pageHead(icon, en, ar, actions = "") {
  return `<div class="page-head"><h1>${h(icon)} ${bi(en, ar)}</h1><div class="page-actions">${actions}</div></div>`;
}

// A box with several choices. Returns the chosen value (null on Cancel) and the state of any checkboxes.
export function choiceBox(message, choices, { checkbox = "" } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-back";
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="modal-msg">${message}</div>
      ${checkbox ? `<label class="check"><input type="checkbox" id="mchk"> ${h(checkbox)}</label>` : ""}
      <div class="actions"><button class="btn" data-x="">Cancel</button>
      ${choices.map((c) => `<button class="btn ${c.tone || ""}" data-x="${h(c.value)}">${h(c.label)}</button>`).join("")}</div></div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener("click", (e) => {
      const b = e.target.closest("[data-x]");
      if (!b) return;
      const chk = wrap.querySelector("#mchk");
      wrap.remove();
      resolve({ value: b.dataset.x || null, checked: chk ? chk.checked : false });
    });
  });
}

// ------------------------------------------------------------------ searchable dropdowns
// Any <input data-list="ID"> becomes a searchable dropdown fed by <datalist id="ID">.
// The person can pick from the list or type a value that isn't in it.
let comboPop = null, comboInput = null, comboItems = [], comboActive = -1;
function comboClose() { if (comboPop) comboPop.remove(); comboPop = null; comboInput = null; comboActive = -1; }
function comboOpen(input) {
  const dl = document.getElementById(input.dataset.list);
  if (!dl) return;
  const all = [...dl.querySelectorAll("option")].map((o) => ({ value: o.value, label: o.textContent.trim() }));
  const q = (input.dataset.typed === "1" ? input.value : "").trim().toLowerCase();
  comboItems = all.filter((o) => !q || o.value.toLowerCase().includes(q) || o.label.toLowerCase().includes(q)).slice(0, 200);
  if (!comboPop) { comboPop = document.createElement("div"); comboPop.className = "combo-pop"; document.body.appendChild(comboPop); }
  comboInput = input;
  const r = input.getBoundingClientRect();
  comboPop.style.left = `${r.left + window.scrollX}px`;
  comboPop.style.top = `${r.bottom + window.scrollY + 2}px`;
  comboPop.style.width = `${Math.max(r.width, 220)}px`;
  comboActive = comboItems.findIndex((o) => o.value === input.value);
  comboPop.innerHTML = comboItems.length
    ? comboItems.map((o, i) => `<div class="combo-opt${i === comboActive ? " on" : ""}${o.value === input.value ? " sel" : ""}" data-i="${i}">
        <span class="cv">${h(o.value)}</span>${o.label && o.label !== o.value ? `<span class="cl">${h(o.label)}</span>` : ""}</div>`).join("")
    : `<div class="combo-empty">${input.dataset.strict ? "No match" : "Not in the list: it will be saved as typed"}</div>`;
}
function comboPick(i) {
  const o = comboItems[i];
  if (!o || !comboInput) return;
  const input = comboInput;
  input.value = o.value;
  input.dataset.typed = "0";
  comboClose();
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
export function initCombos() {
  if (window.__combos) return;
  window.__combos = true;
  document.addEventListener("focusin", (e) => { const t = e.target; if (t.matches && t.matches("input[data-list]")) { t.dataset.typed = "0"; comboOpen(t); } });
  document.addEventListener("input", (e) => { const t = e.target; if (t.matches && t.matches("input[data-list]")) { t.dataset.typed = "1"; comboOpen(t); } });
  document.addEventListener("mousedown", (e) => {
    const opt = e.target.closest(".combo-opt");
    if (opt) { e.preventDefault(); comboPick(Number(opt.dataset.i)); return; }
    if (comboPop && !e.target.closest(".combo-pop") && e.target !== comboInput) comboClose();
  });
  document.addEventListener("click", (e) => { const t = e.target; if (t.matches && t.matches("input[data-list]") && !comboPop) comboOpen(t); });
  document.addEventListener("focusout", (e) => { if (e.target === comboInput) setTimeout(() => { if (document.activeElement !== comboInput) comboClose(); }, 150); });
  document.addEventListener("keydown", (e) => {
    if (!comboPop || e.target !== comboInput) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      comboActive = Math.max(0, Math.min(comboItems.length - 1, comboActive + (e.key === "ArrowDown" ? 1 : -1)));
      comboPop.querySelectorAll(".combo-opt").forEach((el, i) => el.classList.toggle("on", i === comboActive));
      comboPop.querySelector(".combo-opt.on")?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && comboActive >= 0) { e.preventDefault(); comboPick(comboActive); }
    else if (e.key === "Enter") { e.preventDefault(); const t = comboInput; comboClose(); t.dispatchEvent(new Event("change", { bubbles: true })); }
    else if (e.key === "Escape") comboClose();
  });
  window.addEventListener("resize", comboClose);
  window.addEventListener("hashchange", comboClose);
}

// Downloads what the table shows: the filtered rows, after the search box, in the order on screen.
// With opts.workbookState, the person can choose the version 11 workbook filled with those records,
// or a plain table of the rows on screen.
export async function exportTable(root, tableId, cols, rows, fileBase, sheetName, opts = {}) {
  const t = root.querySelector(`#${tableId}`);
  const order = t ? [...t.querySelectorAll("tbody > tr")].filter((tr) => !tr.hidden).map((tr) => Number(tr.dataset.i)) : rows.map((_, i) => i);
  const picked = order.map((i) => rows[i]).filter(Boolean);
  if (!picked.length) { toast("No rows to download. Change the filters or the search.", "warn"); return 0; }
  const d = new Date(), p = (x) => String(x).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  let kind = "table";
  if (opts.workbookState) {
    const pick = await choiceBox(`<p><b>${picked.length} row(s)</b> are shown with your filters and search.</p>
      <p class="small"><b>Workbook</b> is the D365 access control workbook (version 11), filled with only these records. Excel recalculates everything when it opens.</p>
      <p class="small"><b>This table</b> is a simple sheet with the columns on screen.</p>`,
    [{ label: "This table", value: "table" }, { label: "Version 11 workbook", value: "workbook", tone: "primary" }]);
    if (!pick.value) return 0;
    kind = pick.value;
  }
  let blob, name;
  if (kind === "workbook") {
    toast("Filling the workbook… this takes a few seconds.");
    const { downloadWorkbook } = await import("./exporter.js?v=202612201311");
    const sub = opts.workbookState(picked);
    ({ blob } = await downloadWorkbook(sub));
    name = `D365_Access_Control_v11_${fileBase}_${stamp}.xlsx`;
  } else {
    const value = (c, r) => (c.xlsx ? c.xlsx(r) : c.csv ? c.csv(r) : c.get ? c.get(r) : r[c.key]);
    const head = cols.map((c) => ({ en: c.en || "Checks", ar: c.en ? c.ar || "" : "الفحص" }));
    const data = picked.map((r) => cols.map((c) => { const v = value(c, r); return v == null ? "" : v; }));
    blob = await tableToXlsx(sheetName, head, data);
    name = `${fileBase}-${stamp}.xlsx`;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast(`Downloaded ${picked.length} row(s) to Excel.`, "good");
  return picked.length;
}

// The records behind some employees, for the workbook download.
export function stateForEmployees(state, empNos, { requestUids = null, reviewUids = null } = {}) {
  const set = new Set(empNos);
  return { ...state,
    requests: state.requests.filter((r) => (requestUids ? requestUids.has(r.uid) : set.has(r.empNo))),
    reviews: state.reviews.filter((v) => (reviewUids ? reviewUids.has(v.uid) : set.has(v.empNo))) };
}

// Employee filter: pick from the list, or type part of a name or Emp No.
export function empMatch(q, empNo, name) {
  if (!q) return true;
  const x = q.trim().toLowerCase();
  return String(empNo || "").toLowerCase().includes(x) || String(name || "").toLowerCase().includes(x);
}
export function empFilterHTML(accounts, value) {
  const list = accounts.slice().sort((a, b) => a.empNo.localeCompare(b.empNo));
  return `<input class="input emp-filter" data-f="emp" autocomplete="off" data-list="dlEmpFilter" value="${h(value)}" placeholder="Employee name or Emp No · الموظف">
    <datalist id="dlEmpFilter">${list.map((a) => `<option value="${h(a.empNo)}">${h(a.nameEn)} · ${h(a.company)}</option>`).join("")}</datalist>`;
}
