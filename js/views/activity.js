import { h, bi, tableHTML, bindTable, bindSearch, pageHead, exportTable, empFilterHTML, empMatch, confirmBox, toast } from "../ui.js?v=202612201311";
import { todayISO } from "../logic.js?v=202612201311";

export function render(ctx) {
  const { state, store } = ctx;
  const rows = state.log;
  const cols = [
    { key: "at", en: "When", ar: "الوقت", xlsx: (l) => new Date(l.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }), html: (l) => h(new Date(l.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })) },
    { key: "by", en: "Who (name typed)", ar: "من" },
    { key: "action", en: "What", ar: "ماذا" },
    { key: "ref", en: "Record", ar: "السجل", html: (l) => /^REQ-/.test(l.ref) ? `<a href="#/requests/${h(l.ref)}">${h(l.ref)}</a>` : /^REV-/.test(l.ref) ? `<a href="#/reviews/${h(l.ref)}">${h(l.ref)}</a>` : h(l.ref) },
    { key: "detail", en: "Details", ar: "التفاصيل" },
  ];
  const html = `
  ${pageHead("🕘", "Activity", "سجل النشاط", `<button class="btn" id="csv">📗 ${bi("Download to Excel", "تنزيل Excel")}</button><button class="btn" id="trim">Keep the last 1,000</button>`)}
  <p class="muted">Every save in this browser, newest first. The name is the one each person typed when they opened the site, so treat it as a note, not proof of identity.</p>
  <div class="filters"><input class="input" id="q" type="search" placeholder="Search · بحث"><span class="muted">${rows.length} entr${rows.length === 1 ? "y" : "ies"}</span></div>
  ${tableHTML("log", cols, rows, { empty: "Nothing recorded yet." })}`;
  return { html, bind(root) {
    bindTable(root); bindSearch(root.querySelector("#q"), root);
    root.querySelector("#csv").addEventListener("click", () => exportTable(root, "log", cols, rows, "activity", "Activity"));
    root.querySelector("#trim").addEventListener("click", async () => {
      if (rows.length <= 1000) { toast("There are fewer than 1,000 entries."); return; }
      if (!(await confirmBox("Delete all but the newest 1,000 activity entries? Download the CSV first if you need them.", "Delete older entries", true))) return;
      await store.update((s) => { s.log.length = 1000; }, "Deleted older activity entries");
      ctx.rerender();
    });
  } };
}
