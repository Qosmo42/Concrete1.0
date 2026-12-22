import { h, bi, badge, flagDot, flagList, options, field, d, tableHTML, bindTable, bindSearch, toast, confirmBox, pageHead, exportTable, stateForEmployees, empFilterHTML, empMatch } from "../ui.js?v=202612201311";
import { REQUEST_TYPES, REQUEST_STATUSES, DECISIONS } from "../defaults.js?v=202612201311";
import { derive, todayISO, worstFlag, makeUsername, makeEmail, ROLE_TYPES, DETAIL_FIELDS } from "../logic.js?v=202612201311";

export function render(ctx) {
  const id = ctx.parts[1];
  if (id === "new") return form(ctx, null);
  if (id) {
    const r = ctx.state.requests.find((x) => x.id === id);
    if (!r) return { html: `<div class="empty">Request ${h(id)} wasn't found. <a href="#/requests">Back to requests</a></div>` };
    return form(ctx, r);
  }
  return list(ctx);
}

// ================================================================== list
export const REQ_COLS = (state) => [
  { key: "flag", en: "", get: (r) => worstFlag(r.flags), html: (r) => flagDot(r.flags), csv: (r) => r.flags.map((f) => f.msg).join(" · "), cls: "c" },
  { key: "id", en: "Request No", ar: "رقم الطلب" },
  { key: "type", en: "Type", ar: "نوع الطلب", html: (r) => badge(r.type, state) },
  { key: "empNo", en: "Emp No", ar: "الرقم الوظيفي" },
  { key: "effName", en: "Employee", ar: "الموظف" },
  { key: "effCompany", en: "Company", ar: "الشركة", html: (r) => badge(r.effCompany, state) },
  { key: "roles", en: "Roles", ar: "الصلاحيات", get: (r) => (r.roles || []).length,
    html: (r) => (r.roles || []).length ? `${h(r.roles[0].role)}${r.roles.length > 1 ? ` <small class="muted">+${r.roles.length - 1} more</small>` : ""}` : "",
    csv: (r) => (r.roles || []).map((l) => l.role + (l.entity ? ` (${l.entity})` : "")).join("; ") },
  { key: "reason", en: "Reason", ar: "السبب" },
  { key: "requestDate", en: "Request date", ar: "تاريخ الطلب", html: (r) => d(r.requestDate) },
  { key: "status", en: "Status", ar: "الحالة", html: (r) => badge(r.status, state) },
  { key: "decisionDate", en: "Decision date", ar: "تاريخ القرار", html: (r) => d(r.decisionDate) },
  { key: "doneDate", en: "Done date", ar: "تاريخ التنفيذ", html: (r) => d(r.doneDate) },
  { key: "daysOpen", en: "Days", ar: "أيام", cls: "c" },
];

function list({ state, d: D, query }) {
  const f = { status: query.get("status") || "", type: query.get("type") || "", company: query.get("company") || "", open: query.get("open") || "", emp: query.get("emp") || "" };
  let rows = D.requests.slice().sort((a, b) => b.id.localeCompare(a.id));
  if (f.status) rows = rows.filter((r) => r.status === f.status);
  if (f.type) rows = rows.filter((r) => r.type === f.type);
  if (f.company) rows = rows.filter((r) => r.effCompany === f.company);
  if (f.open) rows = rows.filter((r) => r.open);
  if (f.emp) rows = rows.filter((r) => empMatch(f.emp, r.empNo, r.effName));
  const cols = REQ_COLS(state);
  const html = `
  ${pageHead("📝", "Requests", "الطلبات", `<a class="btn primary" href="#/requests/new">➕ ${bi("New request", "طلب جديد")}</a>
    <button class="btn" id="csv">📗 ${bi("Download to Excel", "تنزيل Excel")}</button>`)}
  <p class="muted">Every change goes through a request: account details, roles and account status are built from completed requests.</p>
  <div class="filters">
    ${empFilterHTML(D.accountList, f.emp)}
    <input class="input" id="q" type="search" placeholder="Search anything · بحث">
    <select class="input" data-f="status">${options(REQUEST_STATUSES.map((s) => s.name), f.status, { blankLabel: "All statuses" })}</select>
    <select class="input" data-f="type">${options(REQUEST_TYPES.map((s) => s.name), f.type, { blankLabel: "All types" })}</select>
    <select class="input" data-f="company">${options(state.lists.companies.map((c) => c.code), f.company, { blankLabel: "All companies" })}</select>
    <label class="check"><input type="checkbox" data-f="open" ${f.open ? "checked" : ""}> Open only</label>
    <span class="muted">${rows.length} request(s)</span>
  </div>
  ${tableHTML("reqs", cols, rows, { empty: "No requests match.", rowHref: (r) => "#/requests/" + r.id })}`;
  return { html, bind(root) {
    bindTable(root); bindSearch(root.querySelector("#q"), root);
    root.querySelectorAll("[data-f]").forEach((el) => el.addEventListener("change", () => {
      const p = new URLSearchParams();
      root.querySelectorAll("[data-f]").forEach((x) => {
        const v = x.type === "checkbox" ? (x.checked ? "1" : "") : x.value;
        if (v) p.set(x.dataset.f, v);
      });
      location.hash = "#/requests?" + p.toString();
    }));
    root.querySelector("#csv").addEventListener("click", () => exportTable(root, "reqs", cols, rows, "requests", "Requests", { workbookState: (picked) => stateForEmployees(state, picked.map((r) => r.empNo), { requestUids: new Set(picked.map((r) => r.uid)) }) }));
  } };
}

// ================================================================== form
function blankRequest(ctx) {
  const q = ctx.query;
  return { id: "", uid: "", type: q.get("type") || "", empNo: q.get("emp") || "", nameEn: "", nameAr: "", company: "", dept: "",
    job: "", manager: "", license: "", username: "", userId: "", reason: q.get("reason") || "", requestedBy: ctx.store.userName(),
    requestDate: todayISO(), lineManager: "", approver: "", decision: "", decisionDate: "", done: false, doneDate: "",
    doneBy: "", justification: "", notes: "", roles: q.get("roles") ? JSON.parse(q.get("roles")) : [] };
}

function form(ctx, existing) {
  const { state } = ctx;
  let draft = existing ? JSON.parse(JSON.stringify(existing)) : blankRequest(ctx);
  if (ROLE_TYPES.includes(draft.type) && !draft.roles.length && !existing) draft.roles = [{ role: "", entity: "" }];

  const html = `<div id="reqForm"></div>`;
  return { html, bind(root) {
    const box = root.querySelector("#reqForm");
    const paint = () => { box.innerHTML = formHTML(ctx, draft, existing); wire(); };

    const evaluate = () => {
      const tmp = { ...state, requests: state.requests.filter((x) => x.uid !== draft.uid).concat([{ ...draft, id: draft.id || "REQ-NEW", uid: draft.uid || "new" }]) };
      const D = derive(tmp, todayISO());
      return D.requests.find((x) => x.uid === (draft.uid || "new"));
    };
    const refreshChecks = () => {
      const r = evaluate();
      box.querySelector("#checks").innerHTML = flagList(r.flags);
      box.querySelector("#statusBadge").innerHTML = badge(r.status, state);
      (r.lines || []).forEach((l, i) => {
        const cell = box.querySelector(`[data-line-flags="${i}"]`);
        if (cell) cell.innerHTML = `${l.risk ? badge(l.risk, state) : ""} ${l.flags.map((x) => `<span class="lf lv-${x.level}">${h(x.msg)}</span>`).join(" ")}`;
      });
      const em = box.querySelector("#autoEmail");
      if (em) em.textContent = r.effEmail || "(pick a company and type the name)";
    };

    const read = () => {
      box.querySelectorAll("[data-k]").forEach((el) => {
        const k = el.dataset.k;
        draft[k] = el.type === "checkbox" ? el.checked : el.value.trim ? el.value.trim() : el.value;
      });
      box.querySelectorAll("[data-line]").forEach((row) => {
        const i = Number(row.dataset.line);
        const sel = row.querySelector("[data-lk=held]");
        if (sel) {
          const [role, entity] = (sel.value || "|").split("|");
          draft.roles[i] = { role, entity };
        } else {
          draft.roles[i] = { role: row.querySelector("[data-lk=role]").value.trim(), entity: row.querySelector("[data-lk=entity]").value };
        }
      });
    };

    const wire = () => {
      box.querySelectorAll("[data-k], [data-lk]").forEach((el) => el.addEventListener("change", () => {
        read();
        if (el.dataset.k === "type" || el.dataset.k === "empNo") {
          if (ROLE_TYPES.includes(draft.type) && !draft.roles.length) draft.roles = [{ role: "", entity: "" }];
          if (el.dataset.k === "type" && !ROLE_TYPES.includes(draft.type)) draft.roles = [];
          paint();
        } else refreshChecks();
      }));
      box.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("click", async (e) => {
        e.preventDefault();
        read();
        const act = el.dataset.act;
        if (act === "addLine") { draft.roles.push({ role: "", entity: "" }); paint(); box.querySelector(`[data-line="${draft.roles.length - 1}"] input, [data-line="${draft.roles.length - 1}"] select`)?.focus(); }
        if (act === "delLine") { draft.roles.splice(Number(el.dataset.i), 1); paint(); }
        if (act === "paste") {
          const ta = box.querySelector("#pasteRoles");
          const names = ta.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          draft.roles = draft.roles.filter((l) => l.role).concat(names.map((role) => ({ role, entity: "" })));
          paint();
        }
        if (act === "decide") {
          draft.decision = el.dataset.v;
          draft.decisionDate = draft.decisionDate && existing && existing.decision === draft.decision ? draft.decisionDate : todayISO();
          if (draft.decision !== "Approved") { draft.done = false; draft.doneDate = ""; }
          paint();
        }
        if (act === "undecide") { draft.decision = ""; draft.decisionDate = ""; draft.done = false; draft.doneDate = ""; paint(); }
        if (act === "done") { draft.done = true; draft.doneDate = draft.doneDate || todayISO(); paint(); }
        if (act === "undone") { draft.done = false; draft.doneDate = ""; paint(); }
        if (act === "save") await saveDraft();
        if (act === "delete") await deleteDraft();
      }));
      refreshChecks();
    };

    const saveDraft = async () => {
      read();
      if (!draft.type) { toast("Choose the request type first.", "bad"); return; }
      if (!draft.empNo) { toast("Type the Emp No first.", "bad"); return; }
      if (draft.done && draft.decision !== "Approved") { toast("Only an approved request can be done in F&O.", "bad"); return; }
      draft.roles = (draft.roles || []).filter((l) => (l.role || "").trim());
      if (!ROLE_TYPES.includes(draft.type)) draft.roles = [];
      const r = evaluate();
      const errors = r.flags.filter((x) => x.level === "error");
      if (errors.length && draft.done && !(existing && existing.done)) {
        const go = await confirmBox(`This request has problems (${errors.map((x) => x.msg).join("; ")}). Mark it done in F&O anyway?`, "Save anyway", true);
        if (!go) return;
      }
      const now = new Date().toISOString();
      const before = existing ? { decision: existing.decision, done: existing.done } : {};
      let action = "Changed a request";
      await ctx.store.update((s) => {
        if (!draft.uid) {
          draft.uid = ctx.store.uid();
          draft.id = ctx.store.nextRequestId(s);
          s.counters.req = Number(draft.id.slice(4));
          draft.createdAt = now; draft.createdBy = ctx.store.userName();
          action = "Created a request";
        }
        draft.updatedAt = now; draft.updatedBy = ctx.store.userName();
        if (draft.decision && draft.decision !== before.decision) action = `ERP Manager decision: ${draft.decision}`;
        if (draft.done && !before.done) action = "Marked done in F&O";
        const i = s.requests.findIndex((x) => x.uid === draft.uid);
        if (i >= 0) s.requests[i] = draft; else s.requests.push(draft);
        if (s.sample && action === "Created a request") { /* keep sample flag until cleared */ }
      }, action, draft.id, `${draft.type} · ${draft.empNo}`);
      toast(`${draft.id} saved.`, "good");
      location.hash = "#/requests/" + draft.id;
      ctx.rerender();
    };

    const deleteDraft = async () => {
      if (!existing) return;
      const msg = existing.done
        ? `${existing.id} is done in F&O. Deleting it also removes what it changed from Accounts and Role Grants. Delete it?`
        : `Delete ${existing.id}? This can't be undone, but it stays in the activity log.`;
      if (!(await confirmBox(msg, "Delete", true))) return;
      await ctx.store.update((s) => { s.requests = s.requests.filter((x) => x.uid !== existing.uid); },
        "Deleted a request", existing.id, `${existing.type} · ${existing.empNo}`);
      toast(`${existing.id} deleted.`);
      location.hash = "#/requests";
    };

    paint();
  } };
}

function formHTML(ctx, r, existing) {
  const { state, d: D } = ctx;
  const L = state.lists;
  const acc = D.accounts.get(r.empNo);
  const isNew = r.type === "New Account";
  const isUpd = r.type === "Update Account";
  const roleType = ROLE_TYPES.includes(r.type);
  const ph = (k) => (isUpd && acc ? `Now: ${acc[k] || "(empty)"}` : "");
  const accOptions = D.accountList.slice().sort((a, b) => a.empNo.localeCompare(b.empNo))
    .map((a) => `<option value="${h(a.empNo)}">${h(a.nameEn)} · ${h(a.company)} · ${h(a.status)}</option>`).join("");
  const datalist = (id, arr) => `<datalist id="${id}">${arr.map((x) => `<option value="${h(x)}"></option>`).join("")}</datalist>`;
  const people = L.people.map((p) => p.name);
  const status = existing ? D.requests.find((x) => x.uid === existing.uid)?.status : "Submitted";
  const sel = (k, arr, labelBlank = "") => `<select class="input" data-k="${k}">${options(arr, r[k], { blankLabel: labelBlank })}</select>`;
  const txt = (k, extra = "") => `<input class="input" data-k="${k}" value="${h(r[k])}" ${extra}>`;

  const detail = (isNew || isUpd) ? `
    <fieldset class="card"><legend>${bi(isNew ? "Account details" : "Changes (blank = no change)", isNew ? "بيانات الحساب" : "التعديلات (فارغ = بدون تغيير)")}</legend>
    <div class="grid3">
      ${field("Employee name (English)", "الاسم بالإنجليزي", txt("nameEn", `placeholder="${h(ph("nameEn"))}"`))}
      ${field("Name (Arabic)", "الاسم بالعربي", txt("nameAr", `dir="rtl" placeholder="${h(ph("nameAr"))}"`))}
      ${field("Company", "الشركة", sel("company", L.companies.map((c) => ({ value: c.code, label: `${c.code} · ${c.brand}` })), isUpd ? ph("company") : ""))}
      ${field("Department", "القسم", sel("dept", L.departments.map((x) => x.name), isUpd ? ph("dept") : ""))}
      ${field("Job title", "المسمى الوظيفي", txt("job", `autocomplete="off" data-list="dlJob" placeholder="${h(ph("job"))}"`))}
      ${field("Direct manager", "المدير المباشر", txt("manager", `autocomplete="off" data-list="dlPeople" placeholder="${h(ph("manager"))}"`))}
      ${field("F&O license", "رخصة F&O", sel("license", L.licenses.map((x) => x.name), isUpd ? ph("license") : ""))}
      ${field("Username (blank = first.last)", "اسم المستخدم", txt("username", `placeholder="${h(isNew ? makeUsername(r.nameEn) : ph("username"))}"`))}
      ${field("F&O User ID", "معرّف المستخدم", txt("userId", `maxlength="40" placeholder="${h(ph("userId"))}"`))}
    </div>
    ${isNew ? `<p class="muted">Email: <b id="autoEmail">${h(makeEmail(r.username || makeUsername(r.nameEn), r.company, L))}</b></p>` : ""}
    </fieldset>` : "";

  let rolesBlock = "";
  if (roleType) {
    const held = D.grants.filter((g) => g.empNo === r.empNo && g.status === "Granted");
    const isRemove = r.type === "Remove Role";
    const company = r.company || (acc && acc.company) || "";
    rolesBlock = `
    <fieldset class="card"><legend>${bi(isRemove ? "Roles to remove" : "Roles to grant", isRemove ? "الصلاحيات المطلوب سحبها" : "الصلاحيات المطلوبة")} <small class="muted">(${r.roles.length})</small></legend>
    ${isRemove && !held.length ? `<p class="lv-warn">This employee holds no roles now.</p>` : ""}
    <table class="lines"><thead><tr><th>#</th><th>${bi("Role", "الدور")}</th><th>${bi("Legal entity", "الشركة المطبقة")}</th><th>${bi("Risk and checks", "الخطورة والفحص")}</th><th></th></tr></thead>
    <tbody>${r.roles.map((l, i) => `<tr data-line="${i}"><td class="c">${i + 1}</td>
      ${isRemove
    ? `<td colspan="2"><select class="input" data-lk="held">${options(held.map((g) => ({ value: `${g.role}|${g.entity}`, label: `${g.role} · ${g.entity}` })),
      l.role ? `${l.role}|${l.entity || company}` : "", { blankLabel: "Pick a role this employee holds" })}</select></td>`
    : `<td><input class="input" data-lk="role" autocomplete="off" data-list="dlRoles" value="${h(l.role)}" placeholder="Pick or type a role"></td>
         <td><select class="input" data-lk="entity">${options(L.companies.map((c) => c.code).concat(["ALL"]), l.entity, { blankLabel: `Own company${company ? ` (${company})` : ""}` })}</select></td>`}
      <td data-line-flags="${i}"></td>
      <td><button class="btn small" data-act="delLine" data-i="${i}" title="Remove this line">✖</button></td></tr>`).join("")}</tbody></table>
    <div class="actions"><button class="btn" data-act="addLine">➕ Add a role line</button></div>
    ${isRemove ? "" : `<details><summary>Paste many roles at once</summary>
      <textarea class="input" id="pasteRoles" rows="4" placeholder="One role per line"></textarea>
      <button class="btn" data-act="paste">Add these roles</button></details>`}
    <p class="muted">A role that isn't in the catalog is allowed: it counts as a custom role with risk "Not rated". Blank legal entity = the employee's own company.</p>
    </fieldset>`;
  }

  const dec = r.decision;
  const approval = `
  <fieldset class="card"><legend>${bi("Approval and F&O", "الاعتماد والتنفيذ")}</legend>
    <p class="muted">Requests arrive already approved by the line manager and the department manager. Only the ERP Manager decides here.</p>
    <div class="grid3">
      ${field("Line manager (blank = direct manager)", "المدير المباشر", txt("lineManager", `autocomplete="off" data-list="dlPeople" placeholder="${h(r.manager || (acc && acc.manager) || "")}"`))}
      ${field("ERP Manager (final approver)", "مدير ERP", txt("approver", `autocomplete="off" data-list="dlPeople" placeholder="${h(state.settings.finalApprover)}"`))}
      ${field("Done in F&O by", "نفّذه في F&O", txt("doneBy", `autocomplete="off" data-list="dlPeople" placeholder="${h(state.settings.admin)}"`))}
    </div>
    <div class="decide">
      <span class="lbl">${bi("ERP Manager decision", "قرار مدير ERP")}:</span>
      ${DECISIONS.map((x) => `<button class="btn ${dec === x.name ? "on" : ""}" data-act="decide" data-v="${x.name}">${badge(x.name, state)}</button>`).join("")}
      ${dec ? `<button class="link-btn" data-act="undecide">clear</button>` : ""}
      ${dec ? field("Decision date", "تاريخ القرار", `<input class="input" type="date" data-k="decisionDate" value="${h(r.decisionDate)}">`, { cls: "inline" }) : ""}
    </div>
    <div class="decide">
      <span class="lbl">${bi("Done in F&O", "التنفيذ في F&O")}:</span>
      ${r.done
    ? `<span class="badge done">✔ Done</span> ${field("Done date", "تاريخ التنفيذ", `<input class="input" type="date" data-k="doneDate" value="${h(r.doneDate)}">`, { cls: "inline" })}
         <button class="link-btn" data-act="undone">undo</button>`
    : `<button class="btn" data-act="done" ${dec === "Approved" ? "" : "disabled title=\"The ERP Manager approves first\""}>🛠️ Mark done in F&amp;O</button>`}
    </div>
  </fieldset>`;

  return `
  ${pageHead("📝", existing ? `Request ${existing.id}` : "New request", existing ? "تفاصيل الطلب" : "طلب جديد",
    `<span id="statusBadge">${badge(status, state)}</span><a class="btn" href="#/requests">← All requests</a>`)}
  <div class="form-cols">
   <div class="form-main">
    <fieldset class="card"><legend>${bi("Request", "الطلب")}</legend>
    <div class="grid3">
      ${field("Request type", "نوع الطلب", sel("type", REQUEST_TYPES.map((t) => ({ value: t.name, label: `${t.name} · ${t.ar}` })), "Choose…"))}
      ${field("Emp No", "الرقم الوظيفي", isNew || !r.type
    ? txt("empNo", `placeholder="e.g. E1008" ${r.type ? "" : "disabled"}`)
    : `<input class="input" data-k="empNo" autocomplete="off" data-list="dlAcc" value="${h(r.empNo)}" placeholder="Pick an account">`,
    { hint: !isNew && r.type ? (acc ? `${acc.nameEn} · ${acc.company} · ${acc.status}` : r.empNo ? "No account with this Emp No" : "") : "" })}
      ${field("Reason", "سبب الطلب", sel("reason", L.reasons.map((x) => x.name), "Choose…"))}
      ${field("Requested by", "مقدم الطلب", txt("requestedBy", `autocomplete="off" data-list="dlPeople"`))}
      ${field("Request date", "تاريخ الطلب", `<input class="input" type="date" data-k="requestDate" value="${h(r.requestDate)}">`)}
      ${field("Justification", "المبرر", txt("justification"), { cls: "wide" })}
    </div></fieldset>
    ${detail}
    ${rolesBlock}
    ${r.type ? approval : ""}
    <fieldset class="card"><legend>${bi("Notes", "ملاحظات")}</legend>
      <textarea class="input" data-k="notes" rows="2">${h(r.notes)}</textarea></fieldset>
   </div>
   <aside class="form-side">
    <div class="card sticky">
      <h3>${bi("Checks", "الفحص")}</h3>
      <div id="checks"></div>
      <div class="actions col">
        <button class="btn primary big" data-act="save">💾 Save request</button>
        ${existing ? `<button class="btn danger" data-act="delete">🗑️ Delete request</button>` : ""}
      </div>
      ${existing ? `<p class="muted small">Created ${h((existing.createdAt || "").slice(0, 10))} by ${h(existing.createdBy || "")}<br>Last change ${h((existing.updatedAt || "").slice(0, 16).replace("T", " "))} by ${h(existing.updatedBy || "")}</p>` : ""}
    </div>
   </aside>
  </div>
  ${datalist("dlPeople", people)}${datalist("dlJob", L.jobTitles.map((x) => x.name))}${datalist("dlRoles", L.roles.map((x) => x.name))}
  <datalist id="dlAcc">${accOptions}</datalist>`;
}
