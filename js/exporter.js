// Fills the version 11 workbook template with the website's records and downloads it.
// Only the cells people type in are written; every formula stays, and Excel recalculates
// the whole workbook when it opens (the template is saved with "calculate on load").
import { unzip, readWorkbook, parseSheet, rezip, colLetter, xmlEsc, isoToSerial } from "./xlsx.js?v=202612201311";
import { headerMap, REQ_COLS, LINE_COLS, REV_COLS } from "./importer.js?v=202612201311";
import { fmtDate, isDate, reqNum } from "./logic.js?v=202612201311";

export const TEMPLATE_URL = "assets/template/D365_Access_Control_v11.xlsx";

function headRows(xml, upTo = 16) {
  const cut = xml.indexOf(`<row r="${upTo}"`);
  return parseSheet(cut > 0 ? xml.slice(0, cut) + "</sheetData></worksheet>" : xml);
}

// spec: {s: string} | {n: number} | {f: formula}
function cellXml(ref, style, spec) {
  const s = style ? ` s="${style}"` : "";
  if (!spec) return `<c r="${ref}"${s}/>`;
  if (spec.f != null) return `<c r="${ref}"${s}><f>${xmlEsc(spec.f)}</f></c>`;
  if (spec.n != null) return `<c r="${ref}"${s}><v>${spec.n}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(spec.s)}</t></is></c>`;
}

// writes: Map(row -> Map(col -> spec)); clearCols: Set of columns whose typed values are removed
// below headerRow when not written; restore(col, row) may return a formula to put back.
export function editSheet(xml, { writes, clearCols = new Set(), headerRow, restore }) {
  const done = new Set();
  const out = xml.replace(/<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g, (whole, attrs, tail, inner = "") => {
    const rm = /\br="(\d+)"/.exec(attrs);
    if (!rm) return whole;
    const r = Number(rm[1]);
    if (r <= headerRow) return whole;
    const w = writes.get(r);
    if (!w && !clearCols.size) return whole;
    if (!w && !/<(v|is)>/.test(inner)) return whole;
    const cells = [];
    let changed = false;
    for (const m of inner.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ca = m[1], ci = m[2] || "";
      const ref = /\br="([A-Z]+)\d+"/.exec(ca);
      const col = ref ? colIndexOf(ref[1]) : 0;
      const style = (/\bs="(\d+)"/.exec(ca) || [])[1];
      cells.push({ col, xml: m[0], style, literal: !ci.includes("<f") && /<(v|is)>/.test(ci) });
    }
    if (w) for (const [col, spec] of w) {
      const c = cells.find((x) => x.col === col);
      const ref = colLetter(col) + r;
      if (c) { c.xml = cellXml(ref, c.style, spec); c.written = true; }
      else cells.push({ col, xml: cellXml(ref, null, spec), written: true });
      changed = true;
    }
    for (const c of cells) {
      if (c.written || !c.literal || !clearCols.has(c.col)) continue;
      const f = restore ? restore(c.col, r) : null;
      c.xml = cellXml(colLetter(c.col) + r, c.style, f ? { f } : null);
      changed = true;
    }
    if (w) done.add(r);
    if (!changed) return whole;
    cells.sort((a, b) => a.col - b.col);
    return `<row${attrs}>${cells.map((c) => c.xml).join("")}</row>`;
  });
  const missing = [...writes.keys()].filter((r) => !done.has(r));
  return { xml: out, missing };
}
function colIndexOf(letters) { let n = 0; for (const ch of letters) n = n * 26 + ch.charCodeAt(0) - 64; return n; }

const S = (v) => (v == null || v === "" ? null : { s: String(v) });
const D = (iso) => (isDate(iso) ? { n: isoToSerial(iso) } : null);
const decisionText = (word, iso) => (word ? (isDate(iso) ? `${word} · ${fmtDate(iso)}` : word) : null);

export async function exportWorkbook(state, templateBuf) {
  const zip = await unzip(templateBuf);
  const wb = await readWorkbook(zip);
  const changed = new Map();
  const report = { requests: 0, lines: 0, reviews: 0, tooMany: [] };
  const sheetXml = async (name) => ({ path: wb.sheetPaths[name], xml: await zip.text(wb.sheetPaths[name]) });

  // ---------------------------------------------------------- Requests
  {
    const { path, xml } = await sheetXml("Requests");
    const hm = headerMap(headRows(xml), REQ_COLS);
    if (!hm) throw new Error("The workbook template is missing its Requests columns.");
    const M = hm.map;
    const writes = new Map();
    const sorted = [...state.requests].sort((a, b) => reqNum(a.id) - reqNum(b.id));
    for (const r of sorted) {
      const row = hm.row + reqNum(r.id); // the workbook numbers requests by row: REQ-00001 is the first data row
      const w = new Map();
      const put = (key, spec) => { if (M[key] != null) w.set(M[key], spec); };
      put("type", S(r.type)); put("empNo", S(r.empNo)); put("reason", S(r.reason));
      put("nameEn", S(r.nameEn)); put("nameAr", S(r.nameAr)); put("company", S(r.company)); put("dept", S(r.dept));
      put("job", S(r.job)); put("manager", S(r.manager)); put("license", S(r.license)); put("username", S(r.username));
      put("userId", S(r.userId)); put("requestedBy", S(r.requestedBy)); put("requestDate", D(r.requestDate));
      if (r.lineManager) put("lineManager", S(r.lineManager));
      put("justification", S(r.justification)); put("approver", S(r.approver));
      put("decisionText", S(decisionText(r.decision, r.decisionDate)));
      put("doneText", S(r.done ? decisionText("Done", r.doneDate) : null));
      put("doneBy", S(r.doneBy)); put("notes", S(r.notes));
      writes.set(row, w);
    }
    const clear = ["type", "empNo", "reason", "nameEn", "nameAr", "company", "dept", "job", "manager", "license", "username",
      "userId", "requestedBy", "requestDate", "justification", "approver", "decisionText", "doneText", "doneBy", "notes"]
      .map((k) => M[k]).filter((c) => c != null);
    const res = editSheet(xml, { writes, clearCols: new Set(clear), headerRow: hm.row });
    res.missing.forEach((row) => report.tooMany.push(`REQ-${String(row - hm.row).padStart(5, "0")}`));
    report.requests = writes.size - res.missing.length;
    changed.set(path, res.xml);
  }

  // ---------------------------------------------------------- Request Roles
  {
    const { path, xml } = await sheetXml("Request Roles");
    const hm = headerMap(headRows(xml), LINE_COLS);
    const M = hm.map;
    const writes = new Map();
    let row = hm.row;
    for (const r of [...state.requests].sort((a, b) => reqNum(a.id) - reqNum(b.id))) {
      for (const l of r.roles || []) {
        if (!(l.role || "").trim()) continue;
        row++;
        const w = new Map([[M.reqId, S(r.id)], [M.role, S(l.role)], [M.entity, S(l.entity)]]);
        writes.set(row, w);
      }
    }
    const roleL = colLetter(M.role), reqL = colLetter(M.reqId);
    const restore = (col, r) => (col === M.reqId ? (r === hm.row + 1 ? '""' : `IF(${roleL}${r}="","",${reqL}${r - 1})`) : null);
    const res = editSheet(xml, { writes, clearCols: new Set([M.reqId, M.role, M.entity, M.notes]), headerRow: hm.row, restore });
    if (res.missing.length) report.tooMany.push(`${res.missing.length} role line(s)`);
    report.lines = writes.size - res.missing.length;
    changed.set(path, res.xml);
  }

  // ---------------------------------------------------------- Access Reviews
  {
    const { path, xml } = await sheetXml("Access Reviews");
    const hm = headerMap(headRows(xml), REV_COLS);
    const M = hm.map;
    const writes = new Map();
    let row = hm.row;
    const roleNames = (v) => (v.removeRoles || []).map((k) => k.split("|")[1]).filter(Boolean);
    for (const v of [...state.reviews].sort((a, b) => (a.date || "").localeCompare(b.date || "") || reqNum(a.id) - reqNum(b.id))) {
      row++;
      const extra = v.decision === "Remove some roles" && roleNames(v).length ? `Remove: ${roleNames(v).join(", ")}` : "";
      const notes = [extra, v.notes].filter(Boolean).join(". ");
      writes.set(row, new Map([[M.empNo, S(v.empNo)], [M.date, D(v.date)], [M.decision, S(v.decision)],
        [M.reviewer, S(v.reviewer)], [M.notes, S(notes)]]));
    }
    const res = editSheet(xml, { writes, clearCols: new Set(Object.values(M)), headerRow: hm.row });
    if (res.missing.length) report.tooMany.push(`${res.missing.length} review(s)`);
    report.reviews = writes.size - res.missing.length;
    changed.set(path, res.xml);
  }

  // ---------------------------------------------------------- Lists & Settings
  {
    const { path, xml } = await sheetXml("Lists & Settings");
    const head = headRows(xml, 14);
    let hr = null;
    for (let r = 8; r <= 13 && hr == null; r++) {
      const row = head.get(r);
      if (row && [...row.values()].some((c) => String(c.v).trim().toLowerCase() === "company")) hr = r;
    }
    if (hr != null) {
      const titles = new Map([...head.get(hr).entries()].map(([c, cl]) => [String(cl.v).replace(/^[^A-Za-z0-9]+/, "").trim().toLowerCase(), c]));
      const writes = new Map();
      const clearCols = new Set();
      const L = state.lists;
      const block = (title, rows, keys) => {
        const c0 = titles.get(title);
        if (c0 == null) return;
        keys.forEach((_, i) => clearCols.add(c0 + i));
        rows.forEach((item, i) => {
          const r = hr + 2 + i;
          if (!writes.has(r)) writes.set(r, new Map());
          keys.forEach((k, j) => {
            const v = item[k];
            writes.get(r).set(c0 + j, typeof v === "number" ? { n: v } : S(v));
          });
        });
      };
      block("company", L.companies, ["code", "brand", "domain", "colour"]);
      block("department", L.departments, ["name", "ar", "colour"]);
      block("f&o license type", L.licenses, ["name", "ar", "colour"]);
      block("request reason", L.reasons, ["name", "ar", "colour"]);
      block("risk level", L.risks, ["name", "ar", "days", "colour"]);
      block("job title", L.jobTitles, ["name"]);
      block("approvers & team", L.people, ["name"]);
      block("d365 f&o security role", L.roles, ["name", "risk"]);
      block("role clash: role a", L.clashes, ["a", "b", "why"]);
      // settings: label in column A, value in column D
      const st = state.settings;
      const setRow = (label, spec) => {
        for (const [r, row] of head) {
          if (r >= hr) continue;
          const a = row.get(1);
          if (a && String(a.v).toLowerCase().startsWith(label)) { if (!writes.has(r)) writes.set(r, new Map()); writes.get(r).set(4, spec); }
        }
      };
      setRow("default final approver", S(st.finalApprover));
      setRow("request open too long", { n: Number(st.staleDays) || 7 });
      setRow("default f&o admin", S(st.admin));
      if (isDate(st.goLive)) setRow("go-live date", D(st.goLive));
      // only clear list rows, not the settings above the lists
      const res = editSheet(xml, { writes, clearCols, headerRow: hr + 1 });
      // settings rows sit above the header, so write them in a second pass with no clearing
      const setWrites = new Map([...writes].filter(([r]) => r < hr));
      const res2 = editSheet(res.xml, { writes: setWrites, headerRow: 0 });
      changed.set(path, res2.xml);
    }
  }

  // Excel opens on the Home sheet and recalculates everything on load.
  return { blob: await rezip(zip, changed), report };
}

export async function downloadWorkbook(state, fetchImpl = fetch) {
  const res = await fetchImpl(TEMPLATE_URL, { cache: "no-store" });
  if (!res.ok) throw new Error("The workbook template couldn't be loaded from the website.");
  const buf = await res.arrayBuffer();
  return exportWorkbook(state, buf);
}

