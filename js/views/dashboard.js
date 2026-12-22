import { h, bi, badge, kpi, flagDot, d, tableHTML, bindTable } from "../ui.js?v=202612201311";
import { stats, worstFlag } from "../logic.js?v=202612201311";

export function render({ state, d: D, query }) {
  const s = stats(D);
  const emp = query.get("emp") || "";
  const queue = D.requests.filter((r) => r.open).sort((a, b) => (a.status === b.status ? a.id.localeCompare(b.id) : a.status === "Approved" ? -1 : 1));
  const byCo = state.lists.companies.map((c) => {
    const accs = D.accountList.filter((a) => a.company === c.code);
    return { c, active: accs.filter((a) => a.status === "Active").length,
      roles: D.grants.filter((g) => g.status === "Granted" && (D.accounts.get(g.empNo) || {}).company === c.code).length,
      open: D.requests.filter((r) => r.open && r.effCompany === c.code).length };
  });
  const maxActive = Math.max(1, ...byCo.map((x) => x.active));
  const accOpts = D.accountList.sort((a, b) => a.empNo.localeCompare(b.empNo))
    .map((a) => `<option value="${h(a.empNo)}"${a.empNo === emp ? " selected" : ""}>${h(a.empNo)} · ${h(a.nameEn)}</option>`).join("");

  const html = `
  <div class="page-head"><h1>📊 ${bi("Dashboard", "لوحة المتابعة")}</h1>
    <div class="page-actions"><a class="btn primary" href="#/requests/new">➕ ${bi("New request", "طلب جديد")}</a></div></div>
  <div class="kpis">
    ${kpi(s.activeAccounts, "Active accounts", "حسابات فعّالة", "good", "#/accounts")}
    ${kpi(s.grantedRoles, "Roles granted", "صلاحيات ممنوحة", "", "#/grants")}
    ${kpi(s.highRisk, "High-risk roles", "صلاحيات عالية الخطورة", s.highRisk ? "warn" : "", "#/grants?risk=High")}
    ${kpi(s.submitted, "Waiting for the ERP Manager", "بانتظار اعتماد مدير ERP", s.submitted ? "purple" : "", "#/requests?status=Submitted")}
    ${kpi(s.approved, "Approved, to do in F&O", "معتمد، بانتظار التنفيذ", s.approved ? "blue" : "", "#/requests?status=Approved")}
    ${kpi(s.stale, "Open too long", "مفتوحة لفترة طويلة", s.stale ? "bad" : "", "#/requests?open=1")}
    ${kpi(s.problems, "Open requests with problems", "طلبات فيها مشاكل", s.problems ? "bad" : "", "#/requests?open=1")}
    ${kpi(s.reviewsOverdue, "Reviews overdue", "مراجعات متأخرة", s.reviewsOverdue ? "bad" : "good", "#/reviews")}
  </div>

  <div class="cols2">
    <section class="card">
      <h2>${bi("Work queue", "قائمة العمل")}</h2>
      ${tableHTML("queue", [
        { key: "flag", en: "", get: (r) => worstFlag(r.flags), html: (r) => flagDot(r.flags), cls: "c" },
        { key: "id", en: "Request", ar: "الطلب" },
        { key: "type", en: "Type", ar: "النوع", html: (r) => badge(r.type, state) },
        { key: "effName", en: "Employee", ar: "الموظف", html: (r) => `${h(r.effName)} <small class="muted">${h(r.empNo)}</small>` },
        { key: "status", en: "Status", ar: "الحالة", html: (r) => badge(r.status, state) },
        { key: "daysOpen", en: "Days", ar: "أيام", cls: "c" },
      ], queue, { empty: "No open requests. Nothing is waiting.", rowHref: (r) => "#/requests/" + r.id })}
    </section>
    <section class="card">
      <h2>${bi("By company", "حسب الشركة")}</h2>
      <table class="bars">
        <thead><tr><th>${bi("Company", "الشركة")}</th><th>${bi("Active accounts", "حسابات فعّالة")}</th><th class="c">${bi("Roles", "صلاحيات")}</th><th class="c">${bi("Open", "مفتوحة")}</th></tr></thead>
        <tbody>${byCo.map((x) => `<tr><td>${badge(x.c.code, state)} <small class="muted">${h(x.c.brand)}</small></td>
          <td><div class="bar"><span style="width:${Math.round((x.active / maxActive) * 100)}%"></span></div><b>${x.active}</b></td>
          <td class="c">${x.roles}</td><td class="c">${x.open}</td></tr>`).join("")}</tbody>
      </table>
    </section>
  </div>

  <section class="card">
    <h2>${bi("Look up an employee", "البحث عن موظف")}</h2>
    <select class="input" id="empPick"><option value="">Pick an employee · اختر موظفاً</option>${accOpts}</select>
    ${emp ? employeeCard(emp, state, D) : ""}
  </section>`;

  return { html, bind(root) {
    bindTable(root);
    root.querySelector("#empPick").addEventListener("change", (e) => { location.hash = "#/?keep=1&emp=" + encodeURIComponent(e.target.value); });
  } };
}

export function employeeCard(empNo, state, D) {
  const a = D.accounts.get(empNo);
  if (!a) return `<div class="empty">No account for ${h(empNo)}.</div>`;
  const roles = D.grants.filter((g) => g.empNo === empNo && g.status === "Granted");
  const reqs = D.requests.filter((r) => r.empNo === empNo).sort((x, y) => y.id.localeCompare(x.id));
  return `
  <div class="emp-card">
    <div class="emp-main">
      <div class="emp-name">${h(a.nameEn)} <span class="ar" dir="rtl">${h(a.nameAr)}</span></div>
      <div>${badge(a.status, state)} ${badge(a.company, state)} ${badge(a.license, state)} ${flagDot(a.flags)}</div>
    </div>
    <dl class="facts">
      <dt>Emp No</dt><dd>${h(a.empNo)}</dd><dt>Email</dt><dd>${h(a.email)}</dd><dt>F&amp;O User ID</dt><dd>${h(a.userId)}</dd>
      <dt>Department</dt><dd>${h(a.dept)}</dd><dt>Job title</dt><dd>${h(a.job)}</dd><dt>Direct manager</dt><dd>${h(a.manager)}</dd>
      <dt>Created</dt><dd>${d(a.created)}</dd><dt>Next review</dt><dd>${d(a.nextReview)} ${badge(a.reviewStatus, state)}</dd>
    </dl>
    <div class="actions"><a class="btn" href="#/accounts/${encodeURIComponent(a.empNo)}">Open account</a>
      <a class="btn" href="#/requests/new?emp=${encodeURIComponent(a.empNo)}&type=Add%20Role">Add role</a>
      <a class="btn" href="#/requests/new?emp=${encodeURIComponent(a.empNo)}&type=Remove%20Role">Remove role</a>
      <a class="btn" href="#/reports?type=user&emp=${encodeURIComponent(a.empNo)}">🖨️ User access report</a></div>
  </div>
  <h3>${bi(`Active roles (${roles.length})`, "الصلاحيات الفعّالة")}</h3>
  ${tableHTML("empRoles", [
    { key: "role", en: "Role", ar: "الدور" },
    { key: "entity", en: "Legal entity", ar: "الشركة المطبقة", html: (g) => badge(g.entity, state) },
    { key: "risk", en: "Risk", ar: "الخطورة", html: (g) => badge(g.risk, state) },
    { key: "grantedDate", en: "Granted", ar: "تاريخ المنح", html: (g) => d(g.grantedDate) },
    { key: "nextReview", en: "Next review", ar: "المراجعة القادمة", html: (g) => `${d(g.nextReview)} ${badge(g.reviewStatus, state)}` },
  ], roles, { empty: "No active roles." })}
  <h3>${bi(`Requests (${reqs.length})`, "الطلبات")}</h3>
  ${tableHTML("empReqs", [
    { key: "id", en: "Request", ar: "الطلب" },
    { key: "type", en: "Type", ar: "النوع", html: (r) => badge(r.type, state) },
    { key: "requestDate", en: "Date", ar: "التاريخ", html: (r) => d(r.requestDate) },
    { key: "status", en: "Status", ar: "الحالة", html: (r) => badge(r.status, state) },
  ], reqs, { rowHref: (r) => "#/requests/" + r.id })}`;
}
