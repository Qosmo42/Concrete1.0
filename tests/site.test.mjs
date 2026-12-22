import { GlobalRegistrator } from "@happy-dom/global-registrator";
GlobalRegistrator.register({ url: "https://example.test/site/", width: 1400, height: 900 });
// happy-dom reads <select>.value wrongly (picks the wrong option); emulate the browser rule.
{
  const picked = new WeakMap();
  Object.defineProperty(HTMLSelectElement.prototype, "value", { configurable: true,
    get() { const o = [...this.querySelectorAll("option")]; if (picked.has(this) && o.some((x) => x.getAttribute("value") === picked.get(this))) return picked.get(this);
      const s = o.filter((x) => x.hasAttribute("selected")); const c = s.length ? s[s.length - 1] : o[0]; return c ? (c.getAttribute("value") ?? c.textContent) : ""; },
    set(v) { picked.set(this, String(v)); } });
  Object.defineProperty(HTMLSelectElement.prototype, "options", { configurable: true, get() { return this.querySelectorAll("option"); } });
}

if (!globalThis.crypto?.subtle) { const { webcrypto } = await import("node:crypto"); Object.defineProperty(globalThis, "crypto", { value: webcrypto }); }
HTMLAnchorElement.prototype.click = function () { if (!this.download) location.href = this.href; };
window.print = () => { globalThis.printed = (globalThis.printed || 0) + 1; };
URL.createObjectURL = () => "blob:x"; URL.revokeObjectURL = () => {};
const errors = [];
window.addEventListener("error", (e) => errors.push(e.message || String(e.error)));
process.on("unhandledRejection", (e) => { errors.push("unhandled: " + (e && e.stack || e)); });
document.body.innerHTML = '<div id="app"></div>';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const app = () => $("#app");
const assert = (c, m) => { if (!c) { console.log("FAIL:", m); process.exitCode = 1; } else console.log("ok -", m); };
async function until(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(30); } return false; }
function setVal(el, v) { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); el.dispatchEvent(new Event("input", { bubbles: true })); }
function submit(form) { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }
async function go(hash) { location.hash = hash; window.dispatchEvent(new HashChangeEvent("hashchange")); await sleep(80); }
function noCrash(name) { assert(!app().textContent.includes("Something went wrong"), `${name} renders without error`); }

// use the same module copies as the app (imports carry a ?v= stamp, see tools/stamp.mjs)
const { readFileSync: rf } = await import("node:fs");
const stampQ = (rf(new URL("../js/app.js", import.meta.url), "utf8").match(/store\.js(\?v=\d+)?"/) || [])[1] || "";
const store = await import("../js/store.js" + stampQ);
await import("../js/app.js");
assert(app().textContent.includes("Create a PIN"), "first visit asks to create a PIN");
let f = $("form"); f.elements.a.value = "246810"; f.elements.b.value = "246810"; submit(f);
assert(await until(() => app().textContent.includes("Your name")), "then asks for a name");
f = $("form"); f.elements.a.value = "Yazan"; submit(f);
assert(await until(() => app().textContent.includes("Work queue")), "dashboard shows after unlock");
assert(app().textContent.includes("sample records"), "sample bar shows");
assert(localStorage.getItem("d365acl.vault") && !localStorage.getItem("d365acl.vault").includes("Ahmed"), "records saved encrypted (no plain names in storage)");

for (const h of ["#/requests", "#/accounts", "#/grants", "#/reviews", "#/reports", "#/settings", "#/activity", "#/guide", "#/accounts/E1001", "#/requests/REQ-00010", "#/reviews/REV-00002", "#/?emp=E1001"]) {
  await go(h); noCrash(h);
}
await go("#/accounts"); assert($$("#accs tbody tr").length === 6, "6 sample accounts listed");
await go("#/grants"); assert($$("#grants tbody tr").length === 9, "9 granted roles listed");

await go("#/requests/new?type=Add%20Role&emp=E1003");
noCrash("new request form");
const role = $('[data-lk="role"]'); setVal(role, "Accounts payable clerk");
await sleep(50);
assert(app().textContent.includes("Clashes with Purchasing agent"), "live clash warning on the role line");
setVal($('[data-k="reason"]'), "Job change");
$('[data-act="save"]').click();
assert(await until(() => location.hash.startsWith("#/requests/REQ-00013")), "saved as REQ-00013");
await sleep(100);
[...$$('[data-act="decide"]')].find((b) => b.dataset.v === "Approved").click(); await sleep(50);
assert($('[data-k="decisionDate"]').value.length === 10, "decision date filled automatically");
$('[data-act="done"]').click(); await sleep(50);
assert($('[data-k="doneDate"]').value.length === 10, "done date filled automatically");
$('[data-act="save"]').click(); await sleep(300);
await go("#/grants");
assert($$("#grants tbody tr").length === 10, "completed request adds a role grant");

await go("#/requests/new?type=Remove%20Role&emp=E1001");
const opts = [...$('[data-lk="held"]').options].map((o) => o.textContent).filter(Boolean);
assert(opts.length === 5 && opts.slice(1).every((o) => !o.includes("Sales")), "Remove Role lists only the 4 roles E1001 holds: " + opts.join(" / "));

await go("#/requests/new?type=New%20Account");
setVal($('[data-k="empNo"]'), "E2001"); await sleep(50);
setVal($('[data-k="nameEn"]'), "Rami Al Khatib"); setVal($('[data-k="company"]'), "OIUC"); await sleep(50);
assert($("#autoEmail").textContent === "rami.khatib@ojaimi.sa", "email built automatically: " + $("#autoEmail").textContent);

for (const t of ["user", "accounts", "holders", "open", "due"]) { await go("#/reports?type=" + t); noCrash("report " + t); }
await go("#/reports?type=user&emp=E1001");
assert(app().textContent.includes("ROLE HISTORY") && $$(".signs > div").length === 2, "user access report has history and signature lines");
await go("#/reports?type=accounts");
const rows = $$("table.rep tbody tr");
assert(rows.length === 6 && rows.every((tr) => tr.querySelector(".badge[style*='background']")), "company colour on every report row");
$("#print").click(); assert(globalThis.printed === 1, "print button calls print");

await go("#/settings");
f = $("#pinForm"); f.elements.p0.value = "999999"; f.elements.p1.value = "NewPin2027"; f.elements.p2.value = "NewPin2027"; submit(f);
await sleep(300);
assert(store.currentPinMatches("246810"), "wrong current PIN doesn't change the PIN");
f = $("#pinForm"); f.elements.p0.value = "246810"; f.elements.p1.value = "NewPin2027"; f.elements.p2.value = "NewPin2027"; submit(f);
assert(await until(() => store.currentPinMatches("NewPin2027")), "PIN changed with current + new PIN");
await sleep(400); $("#makeLines").click();
assert(await until(() => $("#pinLines")), "lines for everyone generated");
const lines = $("#pinLines").textContent;
assert(/pinSalt: "[A-Za-z0-9+/=]+",/.test(lines) && /pinCheck: "[A-Za-z0-9+/=]+",/.test(lines) && !lines.includes("NewPin2027"), "PIN lines hold no PIN");
// Excel: download fills the template, upload reads it back
{
  const { readFileSync } = await import("node:fs");
  const tpl = readFileSync(new URL("../assets/template/D365_Access_Control_v11.xlsx", import.meta.url));
  let exported = null;
  globalThis.fetch = window.fetch = async () => ({ ok: true, arrayBuffer: async () => tpl.buffer.slice(tpl.byteOffset, tpl.byteOffset + tpl.byteLength) });
  URL.createObjectURL = (b) => { exported = b; return "blob:x"; };
  $("#toExcel").click();
  assert(await until(() => $("#xlMsg").textContent.startsWith("Workbook ready"), 20000), "Excel download: " + $("#xlMsg").textContent);
  const buf = await exported.arrayBuffer();
  const input = $("#fromExcel");
  Object.defineProperty(input, "files", { configurable: true, value: [new File([buf], "export.xlsx")] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  assert(await until(() => $(".modal"), 20000), "Excel upload shows what the file has");
  assert($(".modal").textContent.includes("13 request(s)"), "upload counts 13 requests: " + $(".modal-msg").textContent.slice(0, 80));
  [...document.querySelectorAll(".modal [data-x]")].find((b) => b.dataset.x === "replace").click();
  assert(await until(() => store.getState().requests.length === 13 && store.getState().requests.some((r) => r.roles.length)), "replace from Excel keeps the 13 requests with their roles");
}
const blob = await store.backupBlob();
assert(blob.format === "d365-access-control-encrypted" && !JSON.stringify(blob).includes("Ahmed"), "backup is encrypted");
const back = await store.readBackupFile(JSON.stringify(blob));
assert(back.requests.length === 13, "backup opens with the PIN");
let wrong = ""; try { await store.readBackupFile(JSON.stringify(blob), "000000"); } catch (e) { wrong = e.message; }
assert(wrong === "WRONG_PIN", "backup won't open with another PIN");

const other = JSON.parse(JSON.stringify(store.getState()));
other.requests.push({ ...other.requests[0], uid: "zzz", id: "REQ-00013", type: "Deactivate Account", empNo: "E1004", roles: [], updatedAt: "2099-01-01" });
const sum = await store.mergeFrom(other);
assert(sum.added === 1 && sum.renumbered === 1 && store.getState().requests.some((r) => r.uid === "zzz" && r.id === "REQ-00014"), "merge keeps both records and renumbers the clash");

$("#lockBtn").click(); await sleep(50);
assert(app().textContent.includes("Enter the PIN"), "lock shows the PIN screen");
f = $("form"); f.elements.a.value = "111111"; submit(f);
assert(await until(() => app().textContent.includes("Wrong PIN")), "wrong PIN rejected");
f = $("form"); f.elements.a.value = "246810"; submit(f);
assert(await until(() => app().textContent.includes("Wrong PIN")), "old PIN no longer opens");
f = $("form"); f.elements.a.value = "NewPin2027"; submit(f);
assert(await until(() => !!document.querySelector("#lockBtn")), "new PIN opens again");
assert(store.getState().requests.length === 14, "records kept after lock");

const newLines = await store.makePinLines("Changed99");
localStorage.setItem("d365acl.localpin", JSON.stringify({ salt: newLines.pinSalt, check: newLines.pinCheck }));
store.lock();
assert(await store.unlock("Changed99") === "needs-old-pin", "new PIN asks for the old one once");
assert(await store.migrateWithOldPin("NewPin2027") === true && store.getState().requests.length === 14, "old PIN re-locks records with the new one");
store.lock();
assert(await store.unlock("Changed99") === "ok", "afterwards the new PIN opens directly");

// employee filter and filtered Excel download
{
  const xl = await import("../js/xlsx.js" + stampQ);
  await go("#/requests?emp=E1001");
  const shown = $$("#reqs tbody tr").map((tr) => tr.cells[3].textContent);
  assert(shown.length > 0 && shown.every((x) => x === "E1001"), "employee filter by Emp No: " + shown.join(","));
  await go("#/requests?emp=sara");
  assert($$("#reqs tbody tr").every((tr) => tr.cells[4].textContent.includes("Sara")), "employee filter by part of a name");
  await go("#/requests");
  const q = $("#q"); q.value = "Add Role"; q.dispatchEvent(new Event("input", { bubbles: true }));
  const visible = $$("#reqs tbody tr").filter((tr) => !tr.hidden).length;
  let blobX = null; URL.createObjectURL = (b) => { blobX = b; return "blob:y"; };
  $("#csv").click();
  assert(await until(() => $(".modal [data-x='table']")), "download asks: workbook or this table");
  $(".modal [data-x='table']").click();
  assert(await until(() => blobX), "Excel download made");
  const zip = await xl.unzip(await blobX.arrayBuffer());
  const sheet = xl.parseSheet(await zip.text("xl/worksheets/sheet1.xml"));
  assert(sheet.size - 1 === visible && visible < 13, `download has only the ${visible} rows on screen (got ${sheet.size - 1})`);
  assert(String(sheet.get(1).get(2).v).startsWith("Request No"), "download has the column titles");
  // workbook with only the filtered employee's records
  await go("#/accounts?emp=E1002");
  blobX = null;
  $("#csv").click();
  assert(await until(() => $(".modal [data-x='workbook']")), "workbook choice offered");
  $(".modal [data-x='workbook']").click();
  assert(await until(() => blobX, 30000), "filtered workbook made");
  const { importWorkbook } = await import("../js/importer.js" + stampQ);
  const back = await importWorkbook(await blobX.arrayBuffer());
  assert(back.requests.length > 0 && back.requests.every((r) => r.empNo === "E1002"), `workbook has only E1002's ${back.requests.length} request(s), numbers kept: ${back.requests.map((r) => r.id).join(",")}`);
  assert(!!$(".toolbar .page-head") && !!$(".toolbar .filters"), "title, buttons and filters sit in the fixed bar");
}

// searchable dropdown
await go("#/requests/new?type=Add%20Role&emp=E1003");
const rin = $('[data-lk="role"]');
rin.focus(); rin.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
assert(await until(() => document.querySelectorAll(".combo-opt").length > 10), "role dropdown opens with the catalog");
rin.value = "warehouse"; rin.dispatchEvent(new Event("input", { bubbles: true }));
await sleep(30);
const optsW = [...document.querySelectorAll(".combo-opt .cv")].map((x) => x.textContent);
assert(optsW.length === 2 && optsW.every((x) => /warehouse/i.test(x)), "typing filters the dropdown: " + optsW.join(", "));
document.querySelector(".combo-opt").dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
await sleep(50);
assert(/Warehouse/.test($('[data-lk="role"]').value), "picking fills the role");

await store.update((s) => { s.requests[0].nameEn = '<img src=x onerror="window.pwned=1">'; }, "test");
await go("#/requests"); await go("#/accounts");
assert(!document.querySelector("img[src='x']") && !window.pwned, "imported text can't inject HTML");

console.log("errors:", errors.length ? errors : "none");
process.exit(process.exitCode || 0);
