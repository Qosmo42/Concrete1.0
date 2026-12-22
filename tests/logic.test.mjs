// Run: node tests/logic.test.mjs
import assert from "node:assert/strict";
import { derive, stats, makeUsername, addDays, fmtDate } from "../js/logic.js";
import { sampleState, emptyState } from "../js/defaults.js";

const today = "2026-12-20";
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log("ok -", name); };

t("username and dates", () => {
  assert.equal(makeUsername("Ahmed Mohammed Saleh"), "ahmed.saleh");
  assert.equal(addDays("2026-12-20", 12), "2027-01-01");
  assert.equal(fmtDate("2026-12-05"), "05-Dec-2026");
});

const s = sampleState(today);
const d = derive(s, today);

t("sample accounts", () => {
  assert.equal(d.accountList.length, 6);
  const a = d.accounts.get("E1001");
  assert.equal(a.email, "ahmed.saleh@ojaimi.sa");
  assert.equal(a.status, "Active");
  assert.equal(a.roles, 4);
  assert.equal(d.accounts.get("E1007"), undefined, "approved but not done yet");
});

t("grants and removal", () => {
  const inv = d.grants.find((g) => g.empNo === "E1005" && g.role === "Inventory manager");
  assert.equal(inv.status, "Revoked");
  assert.equal(inv.revokeRequest, "REQ-00008");
  const ar = d.grants.find((g) => g.role === "Accounts receivable clerk");
  assert.equal(ar.entity, "OISW");
});

t("request statuses and checks", () => {
  const r = (id) => d.byId.get(id);
  assert.equal(r("REQ-00009").status, "Approved");
  assert.ok(r("REQ-00009").flags.some((f) => f.msg.startsWith("Approved: do it")));
  assert.equal(r("REQ-00010").status, "Submitted");
  assert.ok(r("REQ-00010").lines[0].flags.some((f) => f.msg.startsWith("Clashes with Accounts payable clerk")));
  assert.ok(r("REQ-00011").flags.some((f) => f.msg === "Open too long"));
  assert.equal(r("REQ-00012").status, "Rejected");
});

t("reviews", () => {
  const g = d.grants.find((x) => x.empNo === "E1001" && x.role === "Accounting manager");
  assert.equal(g.lastReview, addDays(today, -60));
  assert.equal(g.nextReview, addDays(today, -60 + 180));
  const old = d.grants.find((x) => x.empNo === "E1003");
  assert.equal(old.reviewStatus, "Overdue");   // Normal risk 180 days, granted 198 days ago, never reviewed
  const v = d.reviews.find((x) => x.id === "REV-00002");
  assert.equal(v.pendingRemovals.length, 0);   // already removed by REQ-00008
});

t("scenario: duplicate, remove not held, already granted, deactivate keeps roles flagged", () => {
  const s2 = sampleState(today);
  const base = { requestedBy: "ERP Engineer", requestDate: today, reason: "Other", roles: [] };
  s2.requests.push({ ...base, id: "REQ-00090", type: "New Account", empNo: "E1001", nameEn: "X Y", company: "OITS" });
  s2.requests.push({ ...base, id: "REQ-00091", type: "Remove Role", empNo: "E1002", roles: [{ role: "Sales clerk", entity: "" }] });
  s2.requests.push({ ...base, id: "REQ-00092", type: "Add Role", empNo: "E1002", roles: [{ role: "Accounts payable clerk", entity: "" }, { role: "My custom role", entity: "" }] });
  s2.requests.push({ ...base, id: "REQ-00093", type: "Deactivate Account", empNo: "E1006", decision: "Approved", decisionDate: today, done: true, doneDate: today });
  s2.requests.push({ ...base, id: "REQ-00094", type: "Add Role", empNo: "E1002", requestedBy: "ERP Manager", decision: "Approved", decisionDate: today, roles: [{ role: "Employee", entity: "" }] });
  const d2 = derive(s2, today);
  const r = (id) => d2.byId.get(id);
  assert.ok(r("REQ-00090").flags.some((f) => f.msg.startsWith("This Emp No already has an account")));
  assert.ok(r("REQ-00091").lines[0].flags.some((f) => f.msg.startsWith("Not granted")));
  assert.ok(r("REQ-00092").lines[0].flags.some((f) => f.msg === "Already granted"));
  assert.ok(r("REQ-00092").lines[1].flags.some((f) => f.msg.startsWith("Custom role")));
  assert.equal(r("REQ-00092").lines[1].risk, "Not rated");
  assert.equal(d2.accounts.get("E1006").status, "Inactive");
  assert.ok(d2.accounts.get("E1006").flags.some((f) => f.msg.includes("still has roles")));
  assert.ok(r("REQ-00094").flags.some((f) => f.msg === "Requester approved own request"));
  assert.ok(r("REQ-00011").status === "Submitted");
  assert.ok(r("REQ-00011").flags.some((f) => f.msg.startsWith("Account is already Inactive")));
});

t("empty state", () => {
  const e = derive(emptyState(), today);
  assert.equal(e.accountList.length, 0);
  assert.equal(stats(e).activeAccounts, 0);
});

console.log(JSON.stringify(stats(d)));
console.log(`${pass} tests passed`);
