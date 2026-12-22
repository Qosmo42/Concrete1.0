import { h, bi, badge, options, d, pageHead } from "../ui.js?v=202612201311";
import { ACCOUNT_STATUSES } from "../defaults.js?v=202612201311";
import { fmtDate, todayISO } from "../logic.js?v=202612201311";

const TYPES = [
  { v: "user", en: "User Access Report", ar: "تقرير صلاحيات مستخدم" },
  { v: "accounts", en: "Accounts List", ar: "قائمة الحسابات" },
  { v: "holders", en: "Role Holders", ar: "حاملو الصلاحية" },
  { v: "open", en: "Open Requests", ar: "الطلبات المفتوحة" },
  { v: "due", en: "Access Reviews Due", ar: "المراجعات المستحقة" },
];

export function render(ctx) {
  const { state, d: D, query, store } = ctx;
  const q = { type: query.get("type") || "user", emp: query.get("emp") || "", company: query.get("company") || "ALL",
    status: query.get("status") || "ALL", role: query.get("role") || "" };
  const t = TYPES.find((x) => x.v === q.type) || TYPES[0];
  const accs = D.accountList.slice().sort((a, b) => a.empNo.localeCompare(b.empNo));
  if (q.type === "user" && !q.emp && accs.length) q.emp = accs[0].empNo;
  const roleNames = [...new Set(D.grants.map((g) => g.role))].sort();
  if (q.type === "holders" && !q.role && roleNames.length) q.role = roleNames[0];

  const sel = (k, opts, blank) => `<select class="input" data-q="${k}">${options(opts, q[k], { blank: !!blank, blankLabel: blank || "" })}</select>`;
  const controls = `
  <div class="filters no-print">
    <label>${bi("Report", "التقرير")} ${sel("type", TYPES.map((x) => ({ value: x.v, label: `${x.en} · ${x.ar}` })))}</label>
    ${q.type === "user" ? `<label>${bi("Employee", "الموظف")} ${sel("emp", accs.map((a) => ({ value: a.empNo, label: `${a.empNo} · ${a.nameEn}` })))}</label>` : ""}
    ${q.type !== "user" ? `<label>${bi("Company", "الشركة")} ${sel("company", [{ value: "ALL", label: "ALL" }].concat(state.lists.companies.map((c) => ({ value: c.code, label: `${c.code} · ${c.brand}` }))))}</label>` : ""}
    ${q.type === "accounts" ? `<label>${bi("Status", "الحالة")} ${sel("status", ["ALL"].concat(ACCOUNT_STATUSES.map((s) => s.name)))}</label>` : ""}
    ${q.type === "holders" ? `<label>${bi("Role", "الدور")} ${sel("role", roleNames)}</label>` : ""}
    <button class="btn primary" id="print">🖨️ ${bi("Print or save as PDF", "طباعة")}</button>
  </div>`;

  const coOk = (code) => q.company === "ALL" || code === q.company;
  let body = "";
  let filterLine = "";
  if (q.type === "user") { body = userReport(q.emp, state, D); }
  else if (q.type === "accounts") {
    const rows = accs.filter((a) => coOk(a.company) && (q.status === "ALL" || a.status === q.status));
    filterLine = `Company: ${q.company} · Status: ${q.status} · ${rows.length} account(s)`;
    body = table(["#", "Emp No", "Employee", "Company", "Department", "Email", "Status", "Roles"], rows.map((a, i) =>
      [i + 1, h(a.empNo), `${h(a.nameEn)}<br><span class="ar" dir="rtl">${h(a.nameAr)}</span>`, badge(a.company, state), h(a.dept), h(a.email), badge(a.status, state), a.roles]));
  } else if (q.type === "holders") {
    const rows = D.grants.filter((g) => g.status === "Granted" && g.role === q.role && coOk((D.accounts.get(g.empNo) || {}).company));
    filterLine = `Role: ${q.role} · Company: ${q.company} · ${rows.length} holder(s)`;
    body = table(["#", "Emp No", "Employee", "Company", "Legal entity", "Risk", "Granted", "Next review"], rows.map((g, i) => {
      const a = D.accounts.get(g.empNo) || {};
      return [i + 1, h(g.empNo), h(a.nameEn), badge(a.company, state), badge(g.entity, state), badge(g.risk, state), d(g.grantedDate), d(g.nextReview)];
    }));
  } else if (q.type === "open") {
    const rows = D.requests.filter((r) => r.open && coOk(r.effCompany)).sort((a, b) => a.id.localeCompare(b.id));
    filterLine = `Company: ${q.company} · ${rows.length} open request(s)`;
    body = table(["#", "Request", "Type", "Employee", "Company", "Requested", "Status", "Days"], rows.map((r, i) =>
      [i + 1, h(r.id), badge(r.type, state), `${h(r.effName)} <small>${h(r.empNo)}</small>`, badge(r.effCompany, state), d(r.requestDate), badge(r.status, state), r.daysOpen]));
  } else if (q.type === "due") {
    const rows = D.grants.filter((g) => g.status === "Granted" && (g.reviewStatus === "Overdue" || g.reviewStatus === "Due in 30 days") &&
      coOk((D.accounts.get(g.empNo) || {}).company)).sort((a, b) => a.nextReview.localeCompare(b.nextReview));
    filterLine = `Company: ${q.company} · ${rows.length} role(s) due`;
    body = table(["#", "Employee", "Company", "Role", "Risk", "Last review", "Due", "Status"], rows.map((g, i) => {
      const a = D.accounts.get(g.empNo) || {};
      return [i + 1, `${h(a.nameEn)} <small>${h(g.empNo)}</small>`, badge(a.company, state), h(g.role), badge(g.risk, state), d(g.lastReview), d(g.nextReview), badge(g.reviewStatus, state)];
    }));
  }

  const html = `
  ${pageHead("🖨️", "Reports", "التقارير")}
  ${controls}
  <div class="paper">
    <table class="print-frame"><thead><tr><td>
      <div class="pf-space"></div>
      <div class="rep-head">
        <img src="assets/logo.png" alt="AL OJAIMI Industrial Group">
        <div class="rep-titles"><div class="rep-title">${h(t.en)}</div><div class="rep-title-ar" dir="rtl" lang="ar">${h(t.ar)}</div></div>
      </div>
    </td></tr></thead>
    <tbody><tr><td>
      ${filterLine ? `<div class="rep-filter">${h(filterLine)}</div>` : ""}
      ${body}
    </td></tr></tbody>
    <tfoot><tr><td><div class="pf-space bottom"></div></td></tr></tfoot></table>
  </div>`;
  return { html, bind(root) {
    root.querySelectorAll("[data-q]").forEach((el) => el.addEventListener("change", () => {
      const p = new URLSearchParams(Object.entries(q).filter(([k, v]) => v && !(k === "emp" && el.dataset.q === "type")));
      p.set(el.dataset.q, el.value);
      if (el.dataset.q === "type") { p.delete("role"); }
      location.hash = "#/reports?" + p.toString();
    }));
    root.querySelector("#print").addEventListener("click", () => window.print());
  } };
}

function table(head, rows) {
  if (!rows.length) return `<p class="muted">Nothing to show for these choices.</p>`;
  return `<table class="rep"><thead><tr>${head.map((x) => `<th>${h(x)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c ?? ""}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

function userReport(empNo, state, D) {
  const a = D.accounts.get(empNo);
  if (!a) return `<p class="muted">No account to show. Accounts appear when a New Account request is done in F&amp;O.</p>`;
  const active = D.grants.filter((g) => g.empNo === empNo && g.status === "Granted");
  const reqs = D.requests.filter((r) => r.empNo === empNo).sort((x, y) => x.id.localeCompare(y.id));
  const history = [];
  for (const r of reqs) for (const l of r.lines || []) {
    history.push([h(r.id), h(l.role), r.type === "Remove Role" ? "Revoke" : "Grant", badge(l.entity, state), badge(r.status, state), d(r.decisionDate), d(r.doneDate)]);
  }
  const acctReqs = reqs.filter((r) => !["Add Role", "Remove Role"].includes(r.type));
  return `
  <table class="rep card-table"><tbody>
    <tr><th>Employee</th><td>${h(a.nameEn)}<br><span class="ar" dir="rtl">${h(a.nameAr)}</span></td><th>Emp No</th><td>${h(a.empNo)}</td></tr>
    <tr><th>Company</th><td>${badge(a.company, state)} ${h((state.lists.companies.find((c) => c.code === a.company) || {}).brand || "")}</td><th>Department</th><td>${h(a.dept)}</td></tr>
    <tr><th>Job title</th><td>${h(a.job)}</td><th>Direct manager</th><td>${h(a.manager)}</td></tr>
    <tr><th>Email</th><td>${h(a.email)}</td><th>F&amp;O User ID</th><td>${h(a.userId)}</td></tr>
    <tr><th>F&amp;O license</th><td>${h(a.license)}</td><th>Account status</th><td>${badge(a.status, state)} since ${d(a.statusDate)}</td></tr>
  </tbody></table>
  <h3 class="rep-h">ACTIVE ROLES · الصلاحيات الفعّالة (${active.length})</h3>
  ${table(["#", "Role", "Legal entity", "Risk", "Granted", "Request", "Next review"], active.map((g, i) =>
    [i + 1, h(g.role), badge(g.entity, state), badge(g.risk, state), d(g.grantedDate), h(g.grantRequest), d(g.nextReview)]))}
  <h3 class="rep-h">ROLE HISTORY · سجل الصلاحيات (${history.length})</h3>
  ${table(["Request", "Role", "Action", "Legal entity", "Status", "Decision", "Done"], history)}
  <h3 class="rep-h">ACCOUNT REQUESTS · طلبات الحساب (${acctReqs.length})</h3>
  ${table(["Request", "Type", "Reason", "Requested", "Status", "Decision", "Done"], acctReqs.map((r) =>
    [h(r.id), badge(r.type, state), h(r.reason), d(r.requestDate), badge(r.status, state), d(r.decisionDate), d(r.doneDate)]))}
  <div class="signs">
    <div><div class="sign-line"></div>Line manager · المدير المباشر<br><small>${h(a.manager)}</small><br><small>Date:</small></div>
    <div><div class="sign-line"></div>ERP Manager · مدير ERP<br><small>${h(state.settings.finalApprover)}</small><br><small>Date:</small></div>
  </div>`;
}
