import { h, bi, badge, flagDot, flagList, options, d, tableHTML, bindTable, bindSearch, pageHead, exportTable, stateForEmployees, empFilterHTML, empMatch } from "../ui.js?v=202612201311";
import { ACCOUNT_STATUSES } from "../defaults.js?v=202612201311";
import { worstFlag, todayISO } from "../logic.js?v=202612201311";
import { employeeCard } from "./dashboard.js?v=202612201311";

export const ACC_COLS = (state) => [
  { key: "flag", en: "", get: (a) => worstFlag(a.flags), html: (a) => flagDot(a.flags), csv: (a) => a.flags.map((f) => f.msg).join(" · "), cls: "c" },
  { key: "empNo", en: "Emp No", ar: "الرقم الوظيفي" },
  { key: "nameEn", en: "Employee name", ar: "الاسم" },
  { key: "nameAr", en: "Name (Arabic)", ar: "الاسم بالعربي", html: (a) => `<span dir="rtl">${h(a.nameAr)}</span>` },
  { key: "company", en: "Company", ar: "الشركة", html: (a) => badge(a.company, state) },
  { key: "dept", en: "Department", ar: "القسم" },
  { key: "job", en: "Job title", ar: "المسمى الوظيفي" },
  { key: "manager", en: "Direct manager", ar: "المدير المباشر" },
  { key: "license", en: "F&O license", ar: "رخصة F&O", html: (a) => badge(a.license, state) },
  { key: "email", en: "Email", ar: "البريد" },
  { key: "userId", en: "F&O User ID", ar: "معرّف المستخدم" },
  { key: "status", en: "Status", ar: "الحالة", html: (a) => badge(a.status, state) },
  { key: "created", en: "Created", ar: "تاريخ الإنشاء", html: (a) => d(a.created) },
  { key: "statusDate", en: "Status date", ar: "تاريخ الحالة", html: (a) => d(a.statusDate) },
  { key: "accountRequest", en: "Account request", ar: "طلب فتح الحساب" },
  { key: "roles", en: "Roles", ar: "الصلاحيات", cls: "c" },
  { key: "highRoles", en: "High risk", ar: "عالية الخطورة", cls: "c" },
  { key: "openRequests", en: "Open requests", ar: "طلبات مفتوحة", cls: "c" },
  { key: "nextReview", en: "Next review", ar: "المراجعة القادمة", html: (a) => d(a.nextReview) },
  { key: "reviewStatus", en: "Review", ar: "حالة المراجعة", html: (a) => badge(a.reviewStatus, state) },
];

export function render(ctx) {
  const { state, d: D, parts, query } = ctx;
  if (parts[1]) {
    const a = D.accounts.get(parts[1]);
    return { html: `${pageHead("👤", `Account ${parts[1]}`, "تفاصيل الحساب", `<a class="btn" href="#/accounts">← All accounts</a>`)}
      ${a ? `<section class="card">${flagList(a.flags)}${employeeCard(parts[1], state, D)}
        <div class="actions"><a class="btn" href="#/requests/new?emp=${encodeURIComponent(a.empNo)}&type=Update%20Account">Update details</a>
        <a class="btn" href="#/requests/new?emp=${encodeURIComponent(a.empNo)}&type=Deactivate%20Account">Deactivate</a>
        <a class="btn" href="#/requests/new?emp=${encodeURIComponent(a.empNo)}&type=Reactivate%20Account">Reactivate</a>
        <a class="btn" href="#/reviews/new?emp=${encodeURIComponent(a.empNo)}">Record an access review</a></div></section>`
    : `<div class="empty">No account with this Emp No.</div>`}`, bind: (root) => bindTable(root) };
  }
  const f = { status: query.get("status") || "", company: query.get("company") || "", emp: query.get("emp") || "" };
  let rows = D.accountList.slice().sort((a, b) => a.empNo.localeCompare(b.empNo));
  if (f.status) rows = rows.filter((a) => a.status === f.status);
  if (f.company) rows = rows.filter((a) => a.company === f.company);
  if (f.emp) rows = rows.filter((a) => empMatch(f.emp, a.empNo, a.nameEn));
  const cols = ACC_COLS(state);
  const html = `
  ${pageHead("👤", "Accounts", "الحسابات", `<a class="btn primary" href="#/requests/new?type=New%20Account">➕ ${bi("New account request", "طلب فتح حساب")}</a><button class="btn" id="csv">📗 ${bi("Download to Excel", "تنزيل Excel")}</button>`)}
  <p class="muted">Built from completed requests. Nothing to type here: raise a request to change an account.</p>
  <div class="filters">
    ${empFilterHTML(D.accountList, f.emp)}
    <input class="input" id="q" type="search" placeholder="Search anything · بحث">
    <select class="input" data-f="status">${options(ACCOUNT_STATUSES.map((s) => s.name), f.status, { blankLabel: "All statuses" })}</select>
    <select class="input" data-f="company">${options(state.lists.companies.map((c) => c.code), f.company, { blankLabel: "All companies" })}</select>
    <span class="muted">${rows.length} account(s)</span>
  </div>
  ${tableHTML("accs", cols, rows, { empty: "No accounts yet. They appear when a New Account request is done in F&O.", rowHref: (a) => "#/accounts/" + encodeURIComponent(a.empNo) })}`;
  return { html, bind(root) {
    bindTable(root); bindSearch(root.querySelector("#q"), root);
    root.querySelectorAll("[data-f]").forEach((el) => el.addEventListener("change", () => {
      const p = new URLSearchParams();
      root.querySelectorAll("[data-f]").forEach((x) => { if (x.value) p.set(x.dataset.f, x.value); });
      location.hash = "#/accounts?" + p.toString();
    }));
    root.querySelector("#csv").addEventListener("click", () => exportTable(root, "accs", cols, rows, "accounts", "Accounts", { workbookState: (picked) => stateForEmployees(state, picked.map((a) => a.empNo)) }));
  } };
}
