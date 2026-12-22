import { h, bi, field, options, toast, confirmBox, askText, download, pageHead, choiceBox } from "../ui.js?v=202612201311";
import { importWorkbook } from "../importer.js?v=202612201311";
import { downloadWorkbook } from "../exporter.js?v=202612201311";
import { reqNum } from "../logic.js?v=202612201311";
import { COLOURS, emptyState } from "../defaults.js?v=202612201311";
import { todayISO } from "../logic.js?v=202612201311";
import { CONFIG } from "../config.js?v=202612201311";

const COLOUR_NAMES = Object.keys(COLOURS);
const LISTS = [
  { key: "companies", en: "Companies", ar: "الشركات", fields: [["code", "Code"], ["brand", "Brand"], ["domain", "Email domain"], ["colour", "Colour", "colour"]],
    note: "The code is what requests store. Changing a code doesn't change old requests." },
  { key: "departments", en: "Departments", ar: "الأقسام", fields: [["name", "Department"], ["ar", "Arabic", "ar"], ["colour", "Colour", "colour"]] },
  { key: "licenses", en: "F&O license types", ar: "أنواع الرخص", fields: [["name", "License"], ["ar", "Arabic", "ar"], ["colour", "Colour", "colour"]] },
  { key: "reasons", en: "Request reasons", ar: "أسباب الطلب", fields: [["name", "Reason"], ["ar", "Arabic", "ar"], ["colour", "Colour", "colour"]] },
  { key: "risks", en: "Risk levels and review cycle", ar: "مستويات الخطورة", fixed: true,
    fields: [["name", "Risk", "fixed"], ["ar", "Arabic", "ar"], ["days", "Review every (days)", "number"], ["colour", "Colour", "colour"]] },
  { key: "roles", en: "D365 F&O security roles", ar: "أدوار الأمان", fields: [["name", "Role"], ["risk", "Risk", "risk"]],
    note: "Example catalog of standard F&O role names. Add your custom roles with their risk level." },
  { key: "clashes", en: "Role clashes (segregation of duties)", ar: "تعارض الصلاحيات", fields: [["a", "Role A", "role"], ["b", "Role B", "role"], ["why", "Why they clash"]],
    note: "One person should not hold Role A and Role B together. Requests that would break a rule show a warning." },
  { key: "jobTitles", en: "Job titles", ar: "المسميات الوظيفية", fields: [["name", "Job title"]] },
  { key: "people", en: "Approvers and team", ar: "المعتمدون والفريق", fields: [["name", "Name"]], note: "Replace with real names. Offered in every person field." },
];

export function render(ctx) {
  const { state, store } = ctx;
  const sp = store.sitePin();
  const s = state.settings;
  const html = `
  ${pageHead("📋", "Lists & Settings", "القوائم والإعدادات")}

  <section class="card">
    <h2>🔑 ${bi("Change the PIN", "تغيير رمز الدخول")}</h2>
    <form id="pinForm" class="grid3" autocomplete="off">
      ${field("Current PIN", "الرمز الحالي", `<input class="input" type="password" name="p0" required autocomplete="current-password">`)}
      ${field("New PIN", "الرمز الجديد", `<input class="input" type="password" name="p1" minlength="6" required autocomplete="new-password">`, { hint: "At least 6 characters. 10 or more with letters and numbers is much safer." })}
      ${field("Type the new PIN again", "أعد كتابة الرمز الجديد", `<input class="input" type="password" name="p2" minlength="6" required autocomplete="new-password">`)}
      <div class="field"><span class="lbl">&nbsp;</span><button class="btn primary">🔑 Change PIN</button></div>
    </form>
    <div id="pinStrength" class="muted small"></div>
    <p class="muted small">The new PIN works on this browser straight away, and this browser's records are locked with it. ${sp && sp.fromConfig ? "Other people keep using the PIN published on the website" : "People who open the link on another device set their own PIN the first time"} until you publish the new one for everyone.</p>
    <details id="pubBox"><summary><b>${bi("Make the new PIN the one for everyone", "اعتماد الرمز للجميع")}</b></summary>
      <p class="small">After you change the PIN above, press the button to get two lines. Send them to Claude to publish, or paste them into <code>js/config.js</code> on GitHub in place of the <code>pinSalt</code> and <code>pinCheck</code> lines. The lines don't contain the PIN itself.</p>
      <div class="actions"><button class="btn" id="makeLines">Make the lines for the new PIN</button></div>
      <div id="pinOut"></div>
    </details>
  </section>

  <section class="card">
    <h2>💾 ${bi("Records, backups and Excel", "السجلات والنسخ الاحتياطي وExcel")}</h2>
    <p>Records are saved <b>encrypted in this browser only</b>. Another computer or browser doesn't see them until you send it a backup file or an Excel workbook.</p>
    <div class="io-grid">
      <div class="io"><h3>${bi("Backup file", "نسخة احتياطية")}</h3>
        <p class="small muted">Encrypted with the PIN. Use it to move records to another browser.</p>
        <div class="actions"><button class="btn primary" id="backup">⬇️ Download backup</button>
        <label class="btn">⬆️ Open a backup<input type="file" id="importFile" accept=".d365,.json" hidden></label></div></div>
      <div class="io"><h3>${bi("Excel workbook (version 11 template)", "ملف Excel (القالب الإصدار 11)")}</h3>
        <p class="small muted">The same D365 access control workbook, filled with these records. Excel recalculates everything when it opens. The file isn't encrypted, so keep it safe.</p>
        <div class="actions"><button class="btn primary" id="toExcel">📗 Download as Excel</button>
        <label class="btn">📥 Upload Excel workbook<input type="file" id="fromExcel" accept=".xlsx" hidden></label></div>
        <div id="xlMsg" class="small"></div></div>
    </div>
    <div class="actions">
      ${CONFIG.sharedDataFile ? `<button class="btn" id="getShared">🔄 Get the latest shared records</button>` : ""}
      ${state.sample ? `<button class="btn danger" id="clearSample">🧹 Clear the sample records and start</button>` : ""}
    </div>
  </section>

  <section class="card">
    <h2>⚙️ ${bi("Defaults", "الإعدادات الافتراضية")}</h2>
    <form id="setForm" class="grid3">
      ${field("Final approver (ERP Manager)", "المعتمد النهائي", `<input class="input" name="finalApprover" autocomplete="off" data-list="dlP" value="${h(s.finalApprover)}">`)}
      ${field("F&O administrator (does the change)", "منفّذ التغيير في F&O", `<input class="input" name="admin" autocomplete="off" data-list="dlP" value="${h(s.admin)}">`)}
      ${field("Request open too long after (days)", "تنبيه للطلب المفتوح بعد (أيام)", `<input class="input" type="number" min="1" name="staleDays" value="${h(s.staleDays)}">`)}
      ${field("Go-live date", "تاريخ التشغيل", `<input class="input" type="date" name="goLive" value="${h(s.goLive)}">`)}
      <div class="field"><span class="lbl">&nbsp;</span><button class="btn primary">Save defaults</button></div>
    </form>
    <datalist id="dlP">${state.lists.people.map((p) => `<option value="${h(p.name)}"></option>`).join("")}</datalist>
  </section>

  ${LISTS.map((L) => listEditor(L, state)).join("")}

  <section class="card">
    <h2>🧑 ${bi("This browser", "هذا المتصفح")}</h2>
    <div class="actions">
      <button class="btn" id="rename">Change my name (now: ${h(store.userName())})</button>
      <button class="btn danger" id="wipe">Remove everything from this browser</button>
    </div>
    <p class="muted small">Removing deletes this browser's records and PIN. Download a backup first if you need the records.</p>
  </section>`;

  return { html, bind(root) {
    const pf = root.querySelector("#pinForm");
    let lastNewPin = null;
    pf.elements.p1.addEventListener("input", () => {
      const v = pf.elements.p1.value;
      const score = (v.length >= 10) + /[A-Za-z]/.test(v) + /\d/.test(v) + /[^A-Za-z0-9]/.test(v) + (v.length >= 14);
      root.querySelector("#pinStrength").textContent = v ? `Strength: ${["very weak", "weak", "fair", "good", "strong", "very strong"][score]}` : "";
    });
    pf.addEventListener("submit", async (e) => {
      e.preventDefault();
      const [p0, p1, p2] = [pf.elements.p0.value, pf.elements.p1.value, pf.elements.p2.value];
      if (p1 !== p2) { toast("The two new PINs don't match.", "bad"); return; }
      if (p1 === p0) { toast("The new PIN is the same as the current one.", "warn"); return; }
      const res = await store.changePin(p0, p1);
      if (res === "wrong") { toast("The current PIN isn't right.", "bad"); return; }
      lastNewPin = p1;
      pf.reset(); root.querySelector("#pinStrength").textContent = "";
      toast("PIN changed. Use the new PIN from now on.", "good");
      root.querySelector("#pubBox").open = true;
    });
    root.querySelector("#makeLines").addEventListener("click", async () => {
      let p = lastNewPin;
      if (!p) {
        p = await askText("Type the PIN you want for everyone (normally the one you use now).", { password: true });
        if (p == null) return;
        if (!store.currentPinMatches(p)) { toast("That isn't the PIN this browser uses now. Change the PIN first.", "bad"); return; }
      }
      const lines = await store.makePinLines(p);
      root.querySelector("#pinOut").innerHTML = `
        <pre class="code" id="pinLines">  pinSalt: "${h(lines.pinSalt)}",\n  pinCheck: "${h(lines.pinCheck)}",</pre>
        <div class="actions"><button class="btn" id="copyLines">📋 Copy the lines</button></div>
        <p class="muted small">Once the new lines are live, other browsers ask for their old PIN once, then use the new one.</p>`;
      root.querySelector("#copyLines").addEventListener("click", () => {
        navigator.clipboard.writeText(root.querySelector("#pinLines").textContent).then(() => toast("Copied."), () => toast("Select the lines and copy them.", "warn"));
      });
    });

    root.querySelector("#toExcel").addEventListener("click", async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      const msg = root.querySelector("#xlMsg"); msg.textContent = "Filling the workbook… this takes a few seconds.";
      try {
        const { blob, report } = await downloadWorkbook(store.getState());
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = `D365_Access_Control_v11_${todayISO()}.xlsx`;
        document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        msg.textContent = `Workbook ready: ${report.requests} request(s), ${report.lines} role line(s), ${report.reviews} review(s).` +
          (report.tooMany.length ? ` Didn't fit in the workbook: ${report.tooMany.join(", ")}.` : "");
        await store.save("Downloaded the records as an Excel workbook", "", `${report.requests} requests, ${report.lines} role lines, ${report.reviews} reviews`);
      } catch (err) { msg.textContent = err.message || String(err); }
      btn.disabled = false;
    });

    root.querySelector("#fromExcel").addEventListener("change", async (e) => {
      const file = e.target.files[0]; e.target.value = "";
      if (!file) return;
      const msg = root.querySelector("#xlMsg"); msg.textContent = "Reading the workbook…";
      let wbData;
      try { wbData = await importWorkbook(await file.arrayBuffer()); } catch (err) { msg.textContent = err.message || String(err); return; }
      msg.textContent = "";
      const lines = wbData.requests.reduce((n, r) => n + r.roles.length, 0);
      const info = `<p><b>${h(file.name)}</b> has ${wbData.requests.length} request(s), ${lines} role line(s) and ${wbData.reviews.length} access review(s).</p>` +
        (wbData.skippedExamples ? `<p class="small muted">${wbData.skippedExamples} example row(s) marked EXAMPLE were left out.</p>` : "") +
        (wbData.warnings.length ? `<ul class="small lv-warn">${wbData.warnings.slice(0, 8).map((w) => `<li>${h(w)}</li>`).join("")}</ul>` : "") +
        `<p class="small"><b>Replace</b> swaps the records here for the workbook's. <b>Add</b> keeps the records here and adds the workbook's with new numbers.</p>`;
      const pick = await choiceBox(info, [{ label: "Add to my records", value: "add" }, { label: "Replace my records", value: "replace", tone: "danger" }],
        { checkbox: wbData.lists ? "Also take the lists and settings from the workbook" : "" });
      if (!pick.value) return;
      const now = new Date().toISOString(), who = store.userName();
      await store.update((st) => {
        let nextReq = pick.value === "replace" ? 0 : Math.max(st.counters.req || 0, ...st.requests.map((r) => reqNum(r.id)));
        let nextRev = pick.value === "replace" ? 0 : Math.max(st.counters.rev || 0, ...st.reviews.map((r) => reqNum(r.id)));
        const reqs = wbData.requests.map((r) => ({ ...r, uid: store.uid(), createdAt: now, createdBy: who, updatedAt: now, updatedBy: who,
          id: pick.value === "replace" ? r.id : "REQ-" + String(++nextReq).padStart(5, "0") }));
        const revs = wbData.reviews.map((v) => ({ ...v, uid: store.uid(), createdAt: now, createdBy: who, updatedAt: now, updatedBy: who,
          id: pick.value === "replace" ? v.id : "REV-" + String(++nextRev).padStart(5, "0") }));
        if (pick.value === "replace") { st.requests = reqs; st.reviews = revs; }
        else { st.requests.push(...reqs); st.reviews.push(...revs); }
        st.counters.req = Math.max(0, ...st.requests.map((r) => reqNum(r.id)));
        st.counters.rev = Math.max(0, ...st.reviews.map((r) => reqNum(r.id)));
        if (pick.checked && wbData.lists) { Object.assign(st.lists, wbData.lists); Object.assign(st.settings, wbData.settings || {}); }
        st.sample = false;
      }, pick.value === "replace" ? `Replaced the records from ${file.name}` : `Added records from ${file.name}`, "",
      `${wbData.requests.length} requests, ${wbData.reviews.length} reviews${pick.checked ? ", lists and settings" : ""}`);
      toast(`Imported ${wbData.requests.length} request(s) and ${wbData.reviews.length} review(s).`, "good");
      ctx.rerender();
    });

    root.querySelector("#backup").addEventListener("click", async () => {
      const blob = await store.backupBlob();
      download(`d365-access-backup-${todayISO()}.d365`, JSON.stringify(blob));
      await store.save("Downloaded a backup");
    });

    root.querySelector("#importFile").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const text = await file.text();
      let other;
      try { other = await store.readBackupFile(text); } catch (err) {
        if (err.message !== "WRONG_PIN") { toast(err.message, "bad"); return; }
        const p = await askText("This backup was made with a different PIN. Type that PIN to open it.", { password: true });
        if (p == null) return;
        try { other = await store.readBackupFile(text, p); } catch { toast("That PIN doesn't open this backup.", "bad"); return; }
      }
      const msg = `The backup has ${other.requests.length} request(s) and ${other.reviews.length} review(s).`;
      const replace = await confirmBox(`${msg} Replace everything in this browser with it? Choose Cancel to merge it instead.`, "Replace everything", true);
      if (replace) {
        await store.replaceAll(other, `Replaced all records from ${file.name}`);
        toast("Records replaced from the backup.", "good");
      } else {
        if (!(await confirmBox(`${msg} Merge it with the records in this browser?`, "Merge"))) return;
        const sum = await store.mergeFrom(other, `Merged records from ${file.name}`);
        toast(`Merged: ${sum.added} added, ${sum.updated} updated, ${sum.renumbered} renumbered.`, "good");
      }
      ctx.rerender();
    });

    const getShared = root.querySelector("#getShared");
    if (getShared) getShared.addEventListener("click", async () => {
      try {
        const sum = await store.fetchShared();
        toast(`Shared records merged: ${sum.added} added, ${sum.updated} updated.`, "good");
        ctx.rerender();
      } catch (err) { toast(err.message, "bad"); }
    });

    const clear = root.querySelector("#clearSample");
    if (clear) clear.addEventListener("click", async () => {
      if (!(await confirmBox("Delete the sample requests and reviews and start with an empty register? Your lists and settings stay.", "Clear and start", true))) return;
      await store.update((st) => {
        const fresh = emptyState();
        st.requests = []; st.reviews = []; st.counters = fresh.counters; st.sample = false;
      }, "Cleared the sample records");
      toast("Sample records cleared. You can start entering real requests.", "good");
      ctx.rerender();
    });

    root.querySelector("#setForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      await store.update((st) => {
        st.settings.finalApprover = f.elements.finalApprover.value.trim();
        st.settings.admin = f.elements.admin.value.trim();
        st.settings.staleDays = Math.max(1, Number(f.elements.staleDays.value) || 7);
        st.settings.goLive = f.elements.goLive.value;
      }, "Changed the default settings");
      toast("Defaults saved.", "good");
    });

    root.querySelectorAll("form[data-list]").forEach((form) => bindListEditor(form, ctx));

    root.querySelector("#rename").addEventListener("click", async () => {
      const n = await askText("Your name, as it should appear in the activity log:");
      if (n && n.trim()) { store.setUserName(n); ctx.rerender(); }
    });
    root.querySelector("#wipe").addEventListener("click", async () => {
      if (!(await confirmBox("Remove all records and the PIN from this browser? This can't be undone.", "Remove everything", true))) return;
      store.wipeBrowser();
      location.hash = "";
      location.reload();
    });
  } };
}

function cellInput(type, value, state) {
  if (type === "colour") return `<select class="input" data-c>${options(COLOUR_NAMES, value || "None", { blank: false })}</select>`;
  if (type === "risk") return `<select class="input" data-c>${options(state.lists.risks.map((r) => r.name), value || "Normal", { blank: false })}</select>`;
  if (type === "role") return `<input class="input" data-c autocomplete="off" data-list="dlRolesS" value="${h(value)}">`;
  if (type === "number") return `<input class="input" data-c type="number" min="1" value="${h(value)}">`;
  if (type === "fixed") return `<input class="input" data-c value="${h(value)}" readonly>`;
  if (type === "ar") return `<input class="input" data-c dir="rtl" value="${h(value)}">`;
  return `<input class="input" data-c value="${h(value)}">`;
}

function listEditor(L, state) {
  const rows = state.lists[L.key] || [];
  const rowHTML = (r) => `<tr>${L.fields.map(([k, , type]) => `<td>${cellInput(type, r[k], state)}</td>`).join("")}
    ${L.fixed ? "" : `<td><button type="button" class="btn small" data-del title="Remove">✖</button></td>`}</tr>`;
  return `
  <section class="card">
    <details>
      <summary><h2 class="inline">${bi(L.en, L.ar)} <small class="muted">(${rows.length})</small></h2></summary>
      ${L.note ? `<p class="muted small">${h(L.note)}</p>` : ""}
      <form data-list="${L.key}">
        <table class="lines"><thead><tr>${L.fields.map(([, label]) => `<th>${h(label)}</th>`).join("")}${L.fixed ? "" : "<th></th>"}</tr></thead>
        <tbody>${rows.map(rowHTML).join("")}</tbody></table>
        <template>${rowHTML({})}</template>
        <div class="actions">${L.fixed ? "" : `<button type="button" class="btn" data-add>➕ Add a row</button>`}<button class="btn primary">Save ${h(L.en.toLowerCase())}</button></div>
      </form>
      ${L.fields.some((f) => f[2] === "role") ? `<datalist id="dlRolesS">${state.lists.roles.map((r) => `<option value="${h(r.name)}"></option>`).join("")}</datalist>` : ""}
    </details>
  </section>`;
}

function bindListEditor(form, ctx) {
  const L = LISTS.find((x) => x.key === form.dataset.list);
  const tbody = form.querySelector("tbody");
  form.addEventListener("click", (e) => {
    if (e.target.closest("[data-del]")) e.target.closest("tr").remove();
    if (e.target.closest("[data-add]")) {
      tbody.insertAdjacentHTML("beforeend", form.querySelector("template").innerHTML);
      tbody.lastElementChild.querySelector("input,select").focus();
    }
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rows = [...tbody.rows].map((tr) => {
      const vals = [...tr.querySelectorAll("[data-c]")].map((x) => x.value.trim());
      const o = {};
      L.fields.forEach(([k, , type], i) => { o[k] = type === "number" ? Number(vals[i]) || 0 : vals[i]; });
      return o;
    }).filter((o) => o[L.fields[0][0]]);
    const firstKey = L.fields[0][0];
    const dup = rows.map((r) => r[firstKey].toLowerCase()).find((v, i, a) => a.indexOf(v) !== i);
    if (dup && L.key !== "clashes") { toast(`"${dup}" is listed twice.`, "bad"); return; }
    await ctx.store.update((st) => { st.lists[L.key] = rows; }, `Changed the list: ${L.en}`, "", `${rows.length} row(s)`);
    toast(`${L.en} saved.`, "good");
    ctx.rerender();
  });
}
