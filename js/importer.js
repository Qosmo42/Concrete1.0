// Turns the Excel workbook (the same template as the D365 access control workbook) into records.
import { readWorkbook, excelDate } from "./xlsx.js?v=202612201311";
import { REQUEST_TYPES, REVIEW_DECISIONS, DECISIONS } from "./defaults.js?v=202612201311";

const norm = (s) => String(s ?? "").replace(/^[^A-Za-z0-9]+/, "").trim().toLowerCase();
const str = (v) => (v === "" || v == null ? "" : typeof v === "number" ? String(v) : String(v).trim());

// Find the header row (the one holding all the given titles) and map each key to its column.
export function headerMap(rows, wanted, maxRow = 15) {
  for (let r = 1; r <= maxRow; r++) {
    const row = rows.get(r);
    if (!row) continue;
    const map = {};
    for (const [c, cell] of row) {
      const h = norm(cell.v);
      for (const [key, starts] of Object.entries(wanted)) {
        if (map[key] == null && starts.some((s) => h.startsWith(s))) map[key] = c;
      }
    }
    const required = Object.keys(wanted).filter((k) => !k.startsWith("_"));
    if (required.filter((k) => map[k] != null).length >= Math.min(3, required.length)) return { row: r, map };
  }
  return null;
}

export const REQ_COLS = {
  id: ["request no"], type: ["request type"], empNo: ["emp no"], reason: ["reason"],
  nameEn: ["employee name (english)"], nameAr: ["employee name (arabic)"], company: ["company"], dept: ["department"],
  job: ["job title"], manager: ["direct manager"], license: ["f&o license"], username: ["username (only"],
  userId: ["f&o user id"], requestedBy: ["requested by"], requestDate: ["request date"], lineManager: ["line manager"],
  justification: ["justification"], approver: ["approver"], decisionText: ["erp manager decision"],
  decisionDateCalc: ["decision date"], doneText: ["done in f&o"], doneDateCalc: ["done date"], doneBy: ["done by"], notes: ["notes"],
};
export const LINE_COLS = { reqId: ["request no"], role: ["security role"], entity: ["legal entity"], notes: ["notes"] };
export const REV_COLS = { empNo: ["emp no"], date: ["review date"], decision: ["decision"], reviewer: ["reviewed by"], notes: ["notes"] };

const isExample = (notes) => /^\W*example\b/i.test(String(notes || "").replace(/^[^A-Za-z]+/, ""));

function cell(row, col) {
  if (!row || col == null) return { v: "", f: false };
  return row.get(col) || { v: "", f: false };
}

export async function importWorkbook(buf) {
  const wb = await readWorkbook(buf);
  const out = { requests: [], reviews: [], lists: null, settings: null, skippedExamples: 0, warnings: [], sheetsFound: [] };
  const has = (n) => wb.sheetNames.includes(n);
  if (!has("Requests")) throw new Error("This workbook has no Requests sheet. Use the D365 access control workbook template.");

  // ---------------------------------------------------------- Requests
  const rq = await wb.sheet("Requests");
  const hm = headerMap(rq, REQ_COLS);
  if (!hm || hm.map.type == null || hm.map.empNo == null) throw new Error("The Requests sheet doesn't have the template's column titles (Request Type, Emp No…).");
  out.sheetsFound.push("Requests");
  const M = hm.map;
  const typeNames = REQUEST_TYPES.map((t) => t.name);
  const byId = new Map();
  for (const [r, row] of [...rq.entries()].sort((a, b) => a[0] - b[0])) {
    if (r <= hm.row) continue;
    const g = (k) => cell(row, M[k]);
    const type = str(g("type").v);
    const empNo = str(g("empNo").v);
    if (!type && !empNo) continue;
    if (isExample(g("notes").v)) { out.skippedExamples++; continue; }
    let id = str(g("id").v);
    if (!/^REQ-\d+$/.test(id)) id = "REQ-" + String(r - hm.row).padStart(5, "0");
    const lit = (k) => (g(k).f ? "" : str(g(k).v)); // typed values only, not the workbook's own defaults
    const decText = str(g("decisionText").v);
    const decWord = (decText.split("·")[0] || "").trim();
    const decision = DECISIONS.some((d) => d.name === decWord) ? decWord : "";
    const doneText = str(g("doneText").v);
    const done = /^done\b/i.test(doneText);
    const req = {
      id, type: typeNames.includes(type) ? type : type, empNo, reason: str(g("reason").v),
      nameEn: str(g("nameEn").v), nameAr: str(g("nameAr").v), company: str(g("company").v), dept: str(g("dept").v),
      job: str(g("job").v), manager: str(g("manager").v), license: str(g("license").v), username: str(g("username").v),
      userId: str(g("userId").v), requestedBy: str(g("requestedBy").v), requestDate: excelDate(g("requestDate").v),
      lineManager: lit("lineManager"), justification: str(g("justification").v), approver: str(g("approver").v),
      decision, decisionDate: decision ? (excelDate(decText) || excelDate(g("decisionDateCalc").v)) : "",
      done, doneDate: done ? (excelDate(doneText) || excelDate(g("doneDateCalc").v)) : "",
      doneBy: str(g("doneBy").v), notes: str(g("notes").v), roles: [],
    };
    if (type && !typeNames.includes(type)) out.warnings.push(`${id}: request type "${type}" isn't one of the seven types`);
    if (decText && !decision) out.warnings.push(`${id}: decision "${decText}" wasn't recognised, left blank`);
    if (byId.has(id)) { out.warnings.push(`${id} appears twice; the second one was skipped`); continue; }
    byId.set(id, req);
    out.requests.push(req);
  }

  // ---------------------------------------------------------- Request Roles
  if (has("Request Roles")) {
    const ln = await wb.sheet("Request Roles");
    const lh = headerMap(ln, LINE_COLS);
    if (lh && lh.map.role != null) {
      out.sheetsFound.push("Request Roles");
      let prev = "";
      let orphan = 0;
      for (const [r, row] of [...ln.entries()].sort((a, b) => a[0] - b[0])) {
        if (r <= lh.row) continue;
        const role = str(cell(row, lh.map.role).v);
        let reqId = str(cell(row, lh.map.reqId).v);
        if (!role) { prev = reqId || prev; continue; }
        if (!reqId) reqId = prev;
        prev = reqId;
        if (isExample(cell(row, lh.map.notes).v)) continue;
        const req = byId.get(reqId);
        if (!req) { orphan++; continue; }
        req.roles.push({ role, entity: str(cell(row, lh.map.entity).v) });
      }
      if (orphan) out.warnings.push(`${orphan} role line(s) point to a request that isn't in the file and were skipped`);
    }
  } else out.warnings.push("No Request Roles sheet: requests were imported without their roles");

  // ---------------------------------------------------------- Access Reviews
  if (has("Access Reviews")) {
    const rv = await wb.sheet("Access Reviews");
    const vh = headerMap(rv, REV_COLS);
    if (vh && vh.map.empNo != null) {
      out.sheetsFound.push("Access Reviews");
      let n = 0;
      for (const [r, row] of [...rv.entries()].sort((a, b) => a[0] - b[0])) {
        if (r <= vh.row) continue;
        const g = (k) => cell(row, vh.map[k]);
        const empNo = str(g("empNo").v);
        if (!empNo || g("empNo").f) continue;
        if (isExample(g("notes").v)) { out.skippedExamples++; continue; }
        n++;
        const decision = str(g("decision").v);
        out.reviews.push({ id: "REV-" + String(n).padStart(5, "0"), empNo, date: excelDate(g("date").v),
          decision: REVIEW_DECISIONS.some((d) => d.name === decision) ? decision : "",
          reviewer: str(g("reviewer").v), removeRoles: [], notes: str(g("notes").v) });
      }
    }
  }

  // ---------------------------------------------------------- Lists & Settings
  if (has("Lists & Settings")) {
    const ls = await wb.sheet("Lists & Settings");
    const lists = readLists(ls);
    if (lists) { out.lists = lists.lists; out.settings = lists.settings; out.sheetsFound.push("Lists & Settings"); }
  }
  return out;
}

function readLists(rows) {
  let hr = null;
  for (let r = 1; r <= 20 && hr == null; r++) {
    const row = rows.get(r);
    if (row && [...row.values()].some((c) => norm(c.v) === "company")) hr = r;
  }
  if (hr == null) return null;
  const head = rows.get(hr);
  const colOf = (title, after = 0) => {
    for (const [c, cl] of [...head.entries()].sort((a, b) => a[0] - b[0])) if (c > after && norm(cl.v) === title) return c;
    return null;
  };
  const block = (title, n) => {
    const c = colOf(title);
    if (c == null) return null;
    const out = [];
    for (const [r, row] of [...rows.entries()].sort((a, b) => a[0] - b[0])) {
      if (r <= hr + 1) continue;
      const vals = [];
      for (let i = 0; i < n; i++) vals.push(str(cell(row, c + i).v));
      if (vals[0]) out.push(vals);
    }
    return out;
  };
  const lists = {};
  const co = block("company", 4);
  if (co && co.length) lists.companies = co.map(([code, brand, domain, colour]) => ({ code, brand, domain, colour: colour || "None" }));
  const simple3 = (title, key) => { const b = block(title, 3); if (b && b.length) lists[key] = b.map(([name, ar, colour]) => ({ name, ar, colour: colour || "None" })); };
  simple3("department", "departments");
  simple3("f&o license type", "licenses");
  simple3("request reason", "reasons");
  const risk = block("risk level", 4);
  if (risk && risk.length) lists.risks = risk.map(([name, ar, days, colour]) => ({ name, ar, days: Number(days) || 180, colour: colour || "None" }));
  const jobs = block("job title", 1);
  if (jobs && jobs.length) lists.jobTitles = jobs.map(([name]) => ({ name }));
  const ppl = block("approvers & team", 1);
  if (ppl && ppl.length) lists.people = ppl.map(([name]) => ({ name }));
  const roles = block("d365 f&o security role", 2);
  if (roles && roles.length) lists.roles = roles.map(([name, risk]) => ({ name, risk: risk || "Not rated" }));
  const cl = block("role clash: role a", 3);
  if (cl && cl.length) lists.clashes = cl.map(([a, b, why]) => ({ a, b, why }));

  // settings: label in column A, value in column D, rows above the lists
  const settings = {};
  for (let r = 1; r < hr; r++) {
    const row = rows.get(r);
    if (!row) continue;
    const label = norm(cell(row, 1).v);
    const v = cell(row, 4).v;
    if (label.startsWith("default final approver")) settings.finalApprover = str(v);
    else if (label.startsWith("request open too long")) settings.staleDays = Number(v) || 7;
    else if (label.startsWith("default f&o admin")) settings.admin = str(v);
    else if (label.startsWith("go-live date")) settings.goLive = excelDate(v);
  }
  return { lists, settings };
}
