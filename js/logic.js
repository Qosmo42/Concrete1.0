// The rules of the system. Pure functions: no screen code here, so they can be tested.
import { REQUEST_TYPES } from "./defaults.js?v=202612201311";

export const ROLE_TYPES = ["New Account", "Add Role", "Remove Role"];
export const ACCOUNT_STATUS_TYPES = ["Deactivate Account", "Reactivate Account", "Delete Account"];
export const DETAIL_FIELDS = ["nameEn", "nameAr", "company", "dept", "job", "manager", "license", "username", "userId"];

// ------------------------------------------------------------------ dates
export function todayISO() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function isDate(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
export function addDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  const t = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(iso) {
  if (!isDate(iso)) return "";
  const [y, m, d] = iso.split("-");
  return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
}

// ------------------------------------------------------------------ helpers
export function requestType(name) { return REQUEST_TYPES.find((t) => t.name === name); }
export function reqNum(id) { return Number(String(id || "").replace(/\D/g, "")) || 0; }

export function requestStatus(r) {
  if (r.decision === "Cancelled") return "Cancelled";
  if (r.decision === "Rejected") return "Rejected";
  if (r.decision === "Approved") return r.done ? "Completed" : "Approved";
  return "Submitted";
}
export function isOpenStatus(st) { return st === "Submitted" || st === "Approved"; }

// first.last from the English name, lower case, letters and digits only
export function makeUsername(nameEn) {
  const parts = String(nameEn || "").trim().toLowerCase().replace(/[^a-z0-9\s.-]/g, "").split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return parts[0];
  return `${parts[0]}.${parts[parts.length - 1]}`;
}
export function makeEmail(username, company, lists) {
  if (!username) return "";
  const c = lists.companies.find((x) => x.code === company);
  return c && c.domain ? `${username}@${c.domain}` : "";
}
export function roleRisk(role, lists) {
  const r = lists.roles.find((x) => x.name.toLowerCase() === String(role || "").trim().toLowerCase());
  return r ? r.risk || "Not rated" : "Not rated";
}
export function riskDays(risk, lists) {
  const r = lists.risks.find((x) => x.name === risk);
  return r ? Number(r.days) || 180 : 180;
}
export function grantKey(empNo, role, entity) { return `${empNo}|${role}|${entity}`; }

function clashesBetween(a, b, lists) {
  const A = a.toLowerCase(), B = b.toLowerCase();
  return lists.clashes.find((c) => (c.a.toLowerCase() === A && c.b.toLowerCase() === B) ||
    (c.a.toLowerCase() === B && c.b.toLowerCase() === A));
}

// ------------------------------------------------------------------ derive everything
// Accounts and grants are built from completed requests, in the order they were done in F&O.
export function derive(state, today = todayISO()) {
  const { lists, settings } = state;
  const requests = state.requests.map((r) => ({ ...r, status: requestStatus(r) }));
  const byId = new Map(requests.map((r) => [r.id, r]));

  const completed = requests.filter((r) => r.status === "Completed")
    .sort((a, b) => (a.doneDate || "").localeCompare(b.doneDate || "") || reqNum(a.id) - reqNum(b.id));

  const accounts = new Map();   // empNo -> account
  const grants = [];            // every grant ever made, newest state
  const activeGrant = new Map(); // key -> grant (status Granted)

  const resolveEntity = (line, acc, r) => (line.entity || (acc && acc.company) || r.company || "").trim();

  for (const r of completed) {
    let acc = accounts.get(r.empNo);
    if (r.type === "New Account") {
      if (!acc || acc.status === "Deleted") {
        acc = { empNo: r.empNo, created: r.doneDate, accountRequest: r.id };
        for (const f of DETAIL_FIELDS) acc[f] = r[f] || "";
        acc.usernameOverride = r.username || "";
        acc.status = "Active"; acc.statusDate = r.doneDate; acc.lastStatusRequest = r.id;
        accounts.set(r.empNo, acc);
      }
    } else if (r.type === "Update Account" && acc) {
      for (const f of DETAIL_FIELDS) if (r[f]) acc[f] = r[f];
      if (r.username) acc.usernameOverride = r.username;
      acc.lastUpdate = r.doneDate; acc.lastUpdateRequest = r.id;
    } else if (ACCOUNT_STATUS_TYPES.includes(r.type) && acc) {
      acc.status = requestType(r.type).result;
      acc.statusDate = r.doneDate; acc.lastStatusRequest = r.id;
    }
    if ((r.type === "New Account" || r.type === "Add Role") && acc) {
      for (const line of r.roles || []) {
        const role = (line.role || "").trim();
        if (!role) continue;
        const entity = resolveEntity(line, acc, r);
        const key = grantKey(r.empNo, role, entity);
        if (activeGrant.has(key)) continue;
        const g = { key, empNo: r.empNo, role, entity, risk: roleRisk(role, lists), status: "Granted",
          grantedDate: r.doneDate, grantRequest: r.id, revokedDate: "", revokeRequest: "" };
        grants.push(g); activeGrant.set(key, g);
      }
    }
    if (r.type === "Remove Role" && acc) {
      for (const line of r.roles || []) {
        const role = (line.role || "").trim();
        const key = grantKey(r.empNo, role, resolveEntity(line, acc, r));
        const g = activeGrant.get(key);
        if (g) { g.status = "Revoked"; g.revokedDate = r.doneDate; g.revokeRequest = r.id; activeGrant.delete(key); }
      }
    }
  }

  // usernames and emails
  for (const acc of accounts.values()) {
    acc.username = acc.usernameOverride || makeUsername(acc.nameEn);
    acc.email = makeEmail(acc.username, acc.company, lists);
  }

  // reviews -> grants
  const reviews = [...state.reviews].sort((a, b) => (a.date || "").localeCompare(b.date || "") || reqNum(a.id) - reqNum(b.id));
  for (const g of grants) {
    g.risk = roleRisk(g.role, lists);
    const mine = reviews.filter((v) => v.empNo === g.empNo && isDate(v.date) && v.date >= g.grantedDate);
    const last = mine[mine.length - 1];
    g.lastReview = last ? last.date : "";
    g.reviewId = last ? last.id : "";
    g.reviewedBy = last ? (last.reviewer || (accounts.get(g.empNo) || {}).manager || "") : "";
    g.reviewDecision = last ? last.decision : "";
    g.flaggedInReview = !!(last && last.decision === "Remove some roles" && (last.removeRoles || []).includes(g.key));
    if (g.status === "Granted") {
      const from = g.lastReview && g.lastReview > g.grantedDate ? g.lastReview : g.grantedDate;
      g.nextReview = addDays(from, riskDays(g.risk, lists));
      const left = daysBetween(today, g.nextReview);
      g.reviewStatus = left < 0 ? "Overdue" : left <= 30 ? "Due in 30 days" : "OK";
    } else { g.nextReview = ""; g.reviewStatus = ""; }
    g.flags = [];
    if (g.status === "Granted" && g.flaggedInReview) g.flags.push({ level: "warn", msg: "Last review asked to remove this role" });
    if (g.reviewStatus === "Overdue") g.flags.push({ level: "stale", msg: "Access review overdue" });
    const acc = accounts.get(g.empNo);
    if (g.status === "Granted" && acc && acc.status !== "Active") g.flags.push({ level: "error", msg: `Account is ${acc.status} but still holds this role` });
  }

  // request-level effective values and checks
  for (const r of requests) {
    const acc = accounts.get(r.empNo);
    r.open = isOpenStatus(r.status);
    r.effName = r.nameEn || (acc && acc.nameEn) || "";
    r.effNameAr = r.nameAr || (acc && acc.nameAr) || "";
    r.effCompany = r.company || (acc && acc.company) || "";
    r.effDept = r.dept || (acc && acc.dept) || "";
    r.effManager = r.manager || (acc && acc.manager) || "";
    r.effLineManager = r.lineManager || r.effManager;
    r.effApprover = r.approver || settings.finalApprover;
    r.effDoneBy = r.doneBy || settings.admin;
    if (r.type === "New Account") {
      r.effUsername = r.username || makeUsername(r.nameEn);
      r.effEmail = makeEmail(r.effUsername, r.company, lists);
    } else {
      r.effUsername = acc ? acc.username : "";
      r.effEmail = acc ? acc.email : "";
    }
    r.result = r.status === "Completed" ? (requestType(r.type) || {}).result || "" : "";
    const end = r.open ? today : (r.doneDate || r.decisionDate || r.requestDate);
    r.daysOpen = isDate(r.requestDate) && isDate(end) ? daysBetween(r.requestDate, end) : "";
  }

  for (const r of requests) {
    r.lines = checkLines(r, { accounts, activeGrant, lists });
    r.flags = checkRequest(r, { accounts, requests, lists, settings, today });
  }

  // account-level numbers and checks
  const accList = [...accounts.values()];
  for (const acc of accList) {
    const mine = grants.filter((g) => g.empNo === acc.empNo && g.status === "Granted");
    acc.roles = mine.length;
    acc.highRoles = mine.filter((g) => g.risk === "High").length;
    acc.openRequests = requests.filter((r) => r.empNo === acc.empNo && r.open).length;
    acc.nextReview = mine.map((g) => g.nextReview).sort()[0] || "";
    acc.reviewStatus = acc.nextReview ? (daysBetween(today, acc.nextReview) < 0 ? "Overdue"
      : daysBetween(today, acc.nextReview) <= 30 ? "Due in 30 days" : "OK") : "";
    const f = [];
    if (acc.email && accList.filter((x) => x.email === acc.email).length > 1) f.push({ level: "error", msg: "Duplicate email" });
    if (acc.userId && accList.filter((x) => x.userId === acc.userId).length > 1) f.push({ level: "error", msg: "Duplicate User ID" });
    if (acc.status === "Active" && !acc.userId) f.push({ level: "warn", msg: "User ID missing: raise an Update Account request" });
    if (acc.status === "Active" && !acc.license) f.push({ level: "warn", msg: "License missing" });
    if (acc.company && !acc.email) f.push({ level: "warn", msg: "No email domain for this company" });
    if (acc.status !== "Active" && acc.roles > 0) f.push({ level: "error", msg: `${acc.status} account still has roles: raise a Remove Role request` });
    if (acc.reviewStatus === "Overdue") f.push({ level: "stale", msg: "Access review overdue: add an access review" });
    acc.flags = f;
  }

  // reviews with effective reviewer
  const reviewRows = state.reviews.map((v) => {
    const acc = accounts.get(v.empNo);
    const flags = [];
    if (!v.empNo) flags.push({ level: "error", msg: "Employee missing" });
    else if (!acc) flags.push({ level: "error", msg: "No account for this Emp No" });
    if (!isDate(v.date)) flags.push({ level: "error", msg: "Review date missing" });
    if (!v.decision) flags.push({ level: "error", msg: "Decision missing" });
    if (v.decision === "Remove some roles" && !(v.removeRoles || []).length) flags.push({ level: "warn", msg: "Pick the roles to remove" });
    const pending = (v.removeRoles || []).filter((k) => activeGrant.has(k));
    if (v.decision === "Remove some roles" && pending.length) flags.push({ level: "todo", msg: `${pending.length} role(s) still to remove: raise a Remove Role request` });
    return { ...v, effReviewer: v.reviewer || (acc && acc.manager) || "", name: acc ? acc.nameEn : "",
      company: acc ? acc.company : "", pendingRemovals: pending, flags };
  });

  return { requests, byId, accounts, accountList: accList, grants, activeGrant, reviews: reviewRows, today };
}

// ------------------------------------------------------------------ checks on role lines
export function checkLines(r, ctx) {
  const { accounts, activeGrant, lists } = ctx;
  if (!ROLE_TYPES.includes(r.type)) return [];
  const acc = accounts.get(r.empNo);
  const company = r.company || (acc && acc.company) || "";
  const isAdd = r.type !== "Remove Role";
  const held = [...activeGrant.values()].filter((g) => g.empNo === r.empNo).map((g) => g.role);
  const seen = new Set();
  return (r.roles || []).map((line, i) => {
    const role = (line.role || "").trim();
    const entity = (line.entity || company || "").trim();
    const key = grantKey(r.empNo, role, entity);
    const flags = [];
    const inCatalog = lists.roles.some((x) => x.name.toLowerCase() === role.toLowerCase());
    if (!role) flags.push({ level: "error", msg: "Role missing" });
    else {
      if (!inCatalog) flags.push({ level: "warn", msg: "Custom role, not in the catalog (Not rated)" });
      if (seen.has(key)) flags.push({ level: "error", msg: "Same role and legal entity twice in this request" });
      seen.add(key);
      if (r.open && isAdd && activeGrant.has(key)) flags.push({ level: "error", msg: "Already granted" });
      if (r.open && !isAdd && !activeGrant.has(key)) flags.push({ level: "error", msg: "Not granted, nothing to remove" });
      if (r.open && isAdd) {
        const others = [...held, ...(r.roles || []).filter((_, j) => j !== i).map((l) => (l.role || "").trim())];
        for (const o of others) {
          const c = o && clashesBetween(role, o, lists);
          if (c) { flags.push({ level: "warn", msg: `Clashes with ${o}: ${c.why}` }); break; }
        }
      }
    }
    return { ...line, role, entity, key, risk: role ? roleRisk(role, lists) : "", flags };
  });
}

// ------------------------------------------------------------------ checks on a request
export function checkRequest(r, ctx) {
  const { accounts, requests, settings, today, lists } = ctx;
  const f = [];
  const E = (msg) => f.push({ level: "error", msg });
  const W = (msg) => f.push({ level: "warn", msg });
  const acc = accounts.get(r.empNo);
  if (!r.type) E("Choose the request type");
  if (!r.empNo) E("Emp No missing");
  if (!r.reason) W("Reason missing");
  if (!r.requestedBy) E("Requested By missing");
  if (!isDate(r.requestDate)) E("Request date missing");
  if (r.type === "New Account") {
    if (!r.nameEn) E("Employee name missing");
    if (!r.company) E("Company missing");
    if (!r.dept || !r.license) W("Department or license missing");
    if (!r.manager) W("Direct Manager missing");
    if (r.open && acc && acc.status !== "Deleted") E("This Emp No already has an account: use Update or Reactivate");
    if (r.open && r.effEmail && [...accounts.values()].some((a) => a.email === r.effEmail && a.empNo !== r.empNo))
      E("Email already used by another employee: type a different username");
  }
  if (r.type === "Update Account" && !DETAIL_FIELDS.some((k) => r[k])) W("No change entered");
  if (r.type && r.type !== "New Account" && r.empNo && !acc) E("No account for this Emp No yet");
  if (r.userId && r.userId.length > 20) W("User ID longer than 20 characters");
  if ((r.type === "Add Role" || r.type === "Remove Role") && !(r.roles || []).some((l) => (l.role || "").trim())) E("Add at least one role");
  if ((r.lines || []).some((l) => l.flags.some((x) => x.level === "error"))) E("A role line has a problem");
  else if ((r.lines || []).some((l) => l.flags.some((x) => x.level === "warn"))) W("A role line has a warning");
  if ((r.type === "Add Role" || r.type === "Remove Role") && r.open && acc && acc.status !== "Active") W("Account isn't Active");
  if (r.type === "Reactivate Account" && r.open && acc && acc.status === "Active") W("Account is already Active");
  if (r.type === "Deactivate Account" && r.open && acc && acc.status !== "Active") W(`Account is already ${acc.status}`);
  if (r.open && r.type && !ROLE_TYPES.includes(r.type) &&
    requests.some((o) => o.id !== r.id && o.open && o.empNo === r.empNo && o.type === r.type)) E("Same request already open");
  if (r.done && r.decision !== "Approved") E("Done in F&O before the ERP Manager approved");
  if (r.decision && !isDate(r.decisionDate)) W("Decision date missing");
  if (r.done && !isDate(r.doneDate)) W("Done date missing");
  if (r.decision && r.requestedBy && r.requestedBy === r.effApprover) W("Requester approved own request");
  if ((isDate(r.decisionDate) && isDate(r.requestDate) && r.decisionDate < r.requestDate) ||
    (isDate(r.doneDate) && isDate(r.decisionDate) && r.doneDate < r.decisionDate)) W("Dates out of order");
  if (r.open && Number(r.daysOpen) > Number(settings.staleDays || 7)) f.push({ level: "stale", msg: "Open too long" });
  if (r.status === "Approved") f.push({ level: "todo", msg: "Approved: do it in F&O, then mark it done" });
  return f;
}

export function worstFlag(flags) {
  if (!flags || !flags.length) return "ok";
  if (flags.some((x) => x.level === "error")) return "error";
  if (flags.some((x) => x.level === "warn")) return "warn";
  if (flags.some((x) => x.level === "stale")) return "stale";
  return "todo";
}

// ------------------------------------------------------------------ dashboard numbers
export function stats(d) {
  const accs = d.accountList;
  const active = accs.filter((a) => a.status === "Active");
  const granted = d.grants.filter((g) => g.status === "Granted");
  return {
    activeAccounts: active.length,
    inactiveAccounts: accs.filter((a) => a.status === "Inactive").length,
    deletedAccounts: accs.filter((a) => a.status === "Deleted").length,
    grantedRoles: granted.length,
    highRisk: granted.filter((g) => g.risk === "High").length,
    submitted: d.requests.filter((r) => r.status === "Submitted").length,
    approved: d.requests.filter((r) => r.status === "Approved").length,
    stale: d.requests.filter((r) => r.open && r.flags.some((x) => x.level === "stale")).length,
    problems: d.requests.filter((r) => r.open && worstFlag(r.flags) === "error").length,
    reviewsOverdue: accs.filter((a) => a.reviewStatus === "Overdue").length,
    reviewsSoon: accs.filter((a) => a.reviewStatus === "Due in 30 days").length,
  };
}
