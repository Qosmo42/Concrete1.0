import { h, bi, badge, flagDot, options, d, tableHTML, bindTable, bindSearch, pageHead, exportTable, stateForEmployees, empFilterHTML, empMatch } from "../ui.js?v=202612201311";
import { GRANT_STATUSES, REVIEW_STATUSES } from "../defaults.js?v=202612201311";
import { worstFlag, todayISO } from "../logic.js?v=202612201311";

export const GRANT_COLS = (state, D) => [
  { key: "flag", en: "", get: (g) => worstFlag(g.flags), html: (g) => flagDot(g.flags), csv: (g) => g.flags.map((f) => f.msg).join(" · "), cls: "c" },
  { key: "empNo", en: "Emp No", ar: "الرقم الوظيفي" },
  { key: "name", en: "Employee", ar: "الموظف", get: (g) => (D.accounts.get(g.empNo) || {}).nameEn || "" },
  { key: "company", en: "Company", ar: "الشركة", get: (g) => (D.accounts.get(g.empNo) || {}).company || "",
    html: (g) => badge((D.accounts.get(g.empNo) || {}).company, state) },
  { key: "role", en: "Role", ar: "الدور" },
  { key: "entity", en: "Legal entity", ar: "الشركة المطبقة", html: (g) => badge(g.entity, state) },
  { key: "risk", en: "Risk", ar: "الخطورة", html: (g) => badge(g.risk, state) },
  { key: "status", en: "Status", ar: "الحالة", html: (g) => badge(g.status, state) },
  { key: "grantedDate", en: "Granted", ar: "تاريخ المنح", html: (g) => d(g.grantedDate) },
  { key: "grantRequest", en: "Grant request", ar: "طلب المنح", html: (g) => `<a href="#/requests/${h(g.grantRequest)}">${h(g.grantRequest)}</a>` },
  { key: "revokedDate", en: "Revoked", ar: "تاريخ السحب", html: (g) => d(g.revokedDate) },
  { key: "revokeRequest", en: "Revoke request", ar: "طلب السحب", html: (g) => g.revokeRequest ? `<a href="#/requests/${h(g.revokeRequest)}">${h(g.revokeRequest)}</a>` : "" },
  { key: "lastReview", en: "Last review", ar: "آخر مراجعة", html: (g) => d(g.lastReview) },
  { key: "reviewedBy", en: "Reviewed by", ar: "المراجِع" },
  { key: "nextReview", en: "Next review", ar: "المراجعة القادمة", html: (g) => d(g.nextReview) },
  { key: "reviewStatus", en: "Review", ar: "حالة المراجعة", html: (g) => badge(g.reviewStatus, state) },
];

export function render({ state, d: D, query }) {
  const f = { status: query.get("status") ?? "Granted", company: query.get("company") || "", risk: query.get("risk") || "",
    review: query.get("review") || "", role: query.get("role") || "", emp: query.get("emp") || "" };
  let rows = D.grants.slice().sort((a, b) => a.empNo.localeCompare(b.empNo) || a.role.localeCompare(b.role));
  if (f.status) rows = rows.filter((g) => g.status === f.status);
  if (f.company) rows = rows.filter((g) => (D.accounts.get(g.empNo) || {}).company === f.company);
  if (f.risk) rows = rows.filter((g) => g.risk === f.risk);
  if (f.review) rows = rows.filter((g) => g.reviewStatus === f.review);
  if (f.role) rows = rows.filter((g) => g.role === f.role);
  if (f.emp) rows = rows.filter((g) => empMatch(f.emp, g.empNo, (D.accounts.get(g.empNo) || {}).nameEn));
  const cols = GRANT_COLS(state, D);
  const roleNames = [...new Set(D.grants.map((g) => g.role))].sort();
  const html = `
  ${pageHead("🛡️", "Role Grants", "الصلاحيات الممنوحة", `<button class="btn" id="csv">📗 ${bi("Download to Excel", "تنزيل Excel")}</button>`)}
  <p class="muted">One line per person, role and legal entity, built from completed requests. Next review = last review (or grant date) + the review cycle of the risk level.</p>
  <div class="filters">
    ${empFilterHTML(D.accountList, f.emp)}
    <input class="input" id="q" type="search" placeholder="Search anything · بحث">
    <select class="input" data-f="status">${options(GRANT_STATUSES.map((s) => s.name), f.status, { blankLabel: "Granted and revoked" })}</select>
    <select class="input" data-f="company">${options(state.lists.companies.map((c) => c.code), f.company, { blankLabel: "All companies" })}</select>
    <select class="input" data-f="risk">${options(state.lists.risks.map((r) => r.name), f.risk, { blankLabel: "All risk levels" })}</select>
    <select class="input" data-f="review">${options(REVIEW_STATUSES.map((r) => r.name), f.review, { blankLabel: "Any review status" })}</select>
    <select class="input" data-f="role">${options(roleNames, f.role, { blankLabel: "All roles" })}</select>
    <span class="muted">${rows.length} line(s)</span>
  </div>
  ${tableHTML("grants", cols, rows, { empty: "No role grants match.", rowHref: (g) => "#/accounts/" + encodeURIComponent(g.empNo) })}`;
  return { html, bind(root) {
    bindTable(root); bindSearch(root.querySelector("#q"), root);
    root.querySelectorAll("[data-f]").forEach((el) => el.addEventListener("change", () => {
      const p = new URLSearchParams();
      root.querySelectorAll("[data-f]").forEach((x) => p.set(x.dataset.f, x.value));
      location.hash = "#/grants?" + p.toString();
    }));
    root.querySelector("#csv").addEventListener("click", () => exportTable(root, "grants", cols, rows, "role-grants", "Role Grants", { workbookState: (picked) => stateForEmployees(state, picked.map((g) => g.empNo)) }));
  } };
}
