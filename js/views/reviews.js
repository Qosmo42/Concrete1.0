import { h, bi, badge, flagDot, flagList, options, field, d, tableHTML, bindTable, bindSearch, toast, confirmBox, pageHead, exportTable, stateForEmployees, empFilterHTML, empMatch } from "../ui.js?v=202612201311";
import { REVIEW_DECISIONS } from "../defaults.js?v=202612201311";
import { worstFlag, todayISO } from "../logic.js?v=202612201311";

export function render(ctx) {
  const id = ctx.parts[1];
  if (id === "new") return form(ctx, null);
  if (id) {
    const v = ctx.state.reviews.find((x) => x.id === id);
    return v ? form(ctx, v) : { html: `<div class="empty">Review ${h(id)} wasn't found.</div>` };
  }
  return list(ctx);
}

function list({ state, d: D, query }) {
  const emp = query.get("emp") || "";
  const due = D.accountList.filter((a) => a.reviewStatus === "Overdue" || a.reviewStatus === "Due in 30 days")
    .filter((a) => empMatch(emp, a.empNo, a.nameEn)).sort((a, b) => a.nextReview.localeCompare(b.nextReview));
  const rows = D.reviews.filter((v) => empMatch(emp, v.empNo, v.name)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const cols = [
    { key: "flag", en: "", get: (v) => worstFlag(v.flags), html: (v) => flagDot(v.flags), csv: (v) => v.flags.map((f) => f.msg).join(" · "), cls: "c" },
    { key: "id", en: "Review No", ar: "رقم المراجعة" },
    { key: "empNo", en: "Emp No", ar: "الرقم الوظيفي" },
    { key: "name", en: "Employee", ar: "الموظف" },
    { key: "company", en: "Company", ar: "الشركة", html: (v) => badge(v.company, state) },
    { key: "date", en: "Review date", ar: "تاريخ المراجعة", html: (v) => d(v.date) },
    { key: "effReviewer", en: "Reviewed by", ar: "المراجِع" },
    { key: "decision", en: "Decision", ar: "القرار", html: (v) => badge(v.decision, state) },
    { key: "removeRoles", en: "Roles to remove", ar: "صلاحيات للسحب", get: (v) => (v.removeRoles || []).length, cls: "c",
      csv: (v) => (v.removeRoles || []).map((k) => k.split("|")[1]).join("; ") },
    { key: "notes", en: "Notes", ar: "ملاحظات" },
  ];
  const html = `
  ${pageHead("🔍", "Access Reviews", "مراجعة الصلاحيات", `<a class="btn primary" href="#/reviews/new">➕ ${bi("Record a review", "تسجيل مراجعة")}</a><button class="btn" id="csv">📗 ${bi("Download to Excel", "تنزيل Excel")}</button>`)}
  <div class="filters">${empFilterHTML(D.accountList, emp)}</div>
  <p class="muted">The manager confirms each person still needs their roles. Review cycle by risk level: ${state.lists.risks.map((r) => `${h(r.name)} every ${h(r.days)} days`).join(", ")}.</p>
  <section class="card"><h2>${bi(`Due for review (${due.length})`, "مراجعات مستحقة")}</h2>
  ${tableHTML("due", [
    { key: "empNo", en: "Emp No", ar: "الرقم الوظيفي" },
    { key: "nameEn", en: "Employee", ar: "الموظف" },
    { key: "company", en: "Company", ar: "الشركة", html: (a) => badge(a.company, state) },
    { key: "manager", en: "Direct manager", ar: "المدير المباشر" },
    { key: "roles", en: "Roles", ar: "الصلاحيات", cls: "c" },
    { key: "nextReview", en: "Due", ar: "الاستحقاق", html: (a) => d(a.nextReview) },
    { key: "reviewStatus", en: "Review", ar: "الحالة", html: (a) => badge(a.reviewStatus, state) },
    { key: "go", en: "", html: (a) => `<a class="btn small" href="#/reviews/new?emp=${encodeURIComponent(a.empNo)}">Review</a>` },
  ], due, { empty: "No reviews due in the next 30 days." })}</section>
  <section class="card"><h2>${bi("Reviews recorded", "المراجعات المسجلة")}</h2>
  <div class="filters"><input class="input" id="q" type="search" placeholder="Search anything · بحث"></div>
  ${tableHTML("revs", cols, rows, { empty: "No reviews recorded yet.", rowHref: (v) => "#/reviews/" + v.id })}</section>`;
  return { html, bind(root) {
    bindTable(root); bindSearch(root.querySelector("#q"), root);
    root.querySelector('[data-f="emp"]').addEventListener("change", (e) => {
      location.hash = "#/reviews" + (e.target.value.trim() ? "?emp=" + encodeURIComponent(e.target.value.trim()) : "");
    });
    root.querySelector("#csv").addEventListener("click", () => exportTable(root, "revs", cols, rows, "access-reviews", "Access Reviews", { workbookState: (picked) => stateForEmployees(state, picked.map((v) => v.empNo), { reviewUids: new Set(picked.map((v) => v.uid)) }) }));
  } };
}

function form(ctx, existing) {
  const { state, d: D, query } = ctx;
  const draft = existing ? JSON.parse(JSON.stringify(existing))
    : { id: "", uid: "", empNo: query.get("emp") || "", date: todayISO(), reviewer: "", decision: "", removeRoles: [], notes: "" };
  const html = `<div id="revForm"></div>`;
  return { html, bind(root) {
    const box = root.querySelector("#revForm");
    const paint = () => {
      const acc = D.accounts.get(draft.empNo);
      const held = D.grants.filter((g) => g.empNo === draft.empNo && g.status === "Granted");
      const row = existing ? D.reviews.find((x) => x.uid === existing.uid) : null;
      box.innerHTML = `
      ${pageHead("🔍", existing ? `Review ${existing.id}` : "Record an access review", "تسجيل مراجعة", `<a class="btn" href="#/reviews">← All reviews</a>`)}
      <div class="form-cols"><div class="form-main">
      <fieldset class="card"><legend>${bi("Review", "المراجعة")}</legend><div class="grid3">
        ${field("Employee", "الموظف", `<input class="input" data-k="empNo" autocomplete="off" data-list="dlAcc" value="${h(draft.empNo)}" placeholder="Pick an account">`,
    { hint: acc ? `${acc.nameEn} · ${acc.company} · ${held.length} active role(s)` : draft.empNo ? "No account with this Emp No" : "" })}
        ${field("Review date", "تاريخ المراجعة", `<input class="input" type="date" data-k="date" value="${h(draft.date)}">`)}
        ${field("Reviewed by (blank = direct manager)", "المراجِع", `<input class="input" data-k="reviewer" autocomplete="off" data-list="dlPeople" value="${h(draft.reviewer)}" placeholder="${h(acc ? acc.manager : "")}">`)}
        ${field("Decision", "القرار", `<select class="input" data-k="decision">${options(REVIEW_DECISIONS.map((x) => x.name), draft.decision, { blankLabel: "Choose…" })}</select>`)}
      </div></fieldset>
      <fieldset class="card"><legend>${bi("Roles held now", "الصلاحيات الحالية")}</legend>
        ${held.length ? `<table class="lines"><thead><tr><th>${draft.decision === "Remove some roles" ? "Remove?" : ""}</th><th>Role</th><th>Legal entity</th><th>Risk</th><th>Granted</th><th>Next review</th></tr></thead><tbody>
        ${held.map((g) => `<tr><td class="c">${draft.decision === "Remove some roles" ? `<input type="checkbox" data-rm="${h(g.key)}" ${draft.removeRoles.includes(g.key) ? "checked" : ""}>` : ""}</td>
          <td>${h(g.role)}</td><td>${badge(g.entity, state)}</td><td>${badge(g.risk, state)}</td><td>${d(g.grantedDate)}</td><td>${d(g.nextReview)} ${badge(g.reviewStatus, state)}</td></tr>`).join("")}
        </tbody></table>` : `<p class="muted">${draft.empNo ? "This employee holds no roles now." : "Pick an employee."}</p>`}
      </fieldset>
      <fieldset class="card"><legend>${bi("Notes", "ملاحظات")}</legend><textarea class="input" data-k="notes" rows="2">${h(draft.notes)}</textarea></fieldset>
      </div><aside class="form-side"><div class="card sticky">
        ${row ? flagList(row.flags) : ""}
        <div class="actions col">
          <button class="btn primary big" data-act="save">💾 Save review</button>
          ${row && row.pendingRemovals.length ? `<button class="btn" data-act="raise">📝 Raise a Remove Role request</button>` : ""}
          ${existing ? `<button class="btn danger" data-act="delete">🗑️ Delete review</button>` : ""}
        </div></div></aside></div>
      <datalist id="dlAcc">${D.accountList.map((a) => `<option value="${h(a.empNo)}">${h(a.nameEn)} · ${h(a.company)}</option>`).join("")}</datalist>
      <datalist id="dlPeople">${state.lists.people.map((p) => `<option value="${h(p.name)}"></option>`).join("")}</datalist>`;

      box.querySelectorAll("[data-k]").forEach((el) => el.addEventListener("change", () => { read(); paint(); }));
      box.querySelectorAll("[data-rm]").forEach((el) => el.addEventListener("change", read));
      box.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("click", async () => {
        read();
        if (el.dataset.act === "save") await save();
        if (el.dataset.act === "delete") {
          if (!(await confirmBox(`Delete ${existing.id}?`, "Delete", true))) return;
          await ctx.store.update((s) => { s.reviews = s.reviews.filter((x) => x.uid !== existing.uid); }, "Deleted an access review", existing.id, existing.empNo);
          location.hash = "#/reviews";
        }
        if (el.dataset.act === "raise") {
          const lines = row.pendingRemovals.map((k) => { const [, role, entity] = k.split("|"); return { role, entity }; });
          location.hash = `#/requests/new?type=${encodeURIComponent("Remove Role")}&emp=${encodeURIComponent(draft.empNo)}&reason=${encodeURIComponent("Access review finding")}&roles=${encodeURIComponent(JSON.stringify(lines))}`;
        }
      }));
    };
    const read = () => {
      box.querySelectorAll("[data-k]").forEach((el) => { draft[el.dataset.k] = el.value.trim(); });
      const boxes = box.querySelectorAll("[data-rm]");
      if (draft.decision === "Remove some roles") draft.removeRoles = [...boxes].filter((x) => x.checked).map((x) => x.dataset.rm);
      else draft.removeRoles = [];
    };
    const save = async () => {
      if (!D.accounts.get(draft.empNo)) { toast("Pick an employee who has an account.", "bad"); return; }
      if (!draft.decision) { toast("Choose the decision.", "bad"); return; }
      const now = new Date().toISOString();
      let action = "Changed an access review";
      await ctx.store.update((s) => {
        if (!draft.uid) {
          draft.uid = ctx.store.uid(); draft.id = ctx.store.nextReviewId(s); s.counters.rev = Number(draft.id.slice(4));
          draft.createdAt = now; draft.createdBy = ctx.store.userName(); action = "Recorded an access review";
        }
        draft.updatedAt = now; draft.updatedBy = ctx.store.userName();
        const i = s.reviews.findIndex((x) => x.uid === draft.uid);
        if (i >= 0) s.reviews[i] = draft; else s.reviews.push(draft);
      }, action, draft.id, `${draft.empNo} · ${draft.decision}`);
      toast(`${draft.id} saved.`, "good");
      location.hash = "#/reviews/" + draft.id;
      ctx.rerender();
    };
    paint();
  } };
}
