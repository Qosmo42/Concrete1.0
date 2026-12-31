"use strict";
const $ = (s) => document.querySelector(s),
  page = $("#page"),
  dialog = $("#dialog"),
  token = $("meta[name=csrf]").content;
let chartDays = "7",
  state,
  plot,
  selected,
  files = [],
  latest = "",
  timer,
  active,
  route,
  pageVersion = 0;
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const ico = (n) =>
  `<svg class="icon" aria-hidden="true"><use href="/static/icons.svg#${n}"/></svg>`;
const num = (n) =>
  Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const money = (n) => "$" + num(n);
function size(n) {
  let i = 0;
  while (n >= 1024 && i < 4) {
    i++;
    n /= 1024;
  }
  return num(n) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][i];
}
function date(s, time = true) {
  return s
    ? new Date(s).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
      })
    : "—";
}
function elapsed(n) {
  return n == null
    ? "—"
    : n === 0
      ? "0 s"
      : n < 1
        ? n < 0.016
          ? Math.max(1, Math.round(n * 60000)) + " ms"
          : num(n * 60) + " s"
        : n < 60
          ? num(n) + " min"
          : num(n / 60) + " h";
}
function duration(j) {
  return j.finished_at
    ? elapsed((new Date(j.finished_at) - new Date(j.started_at)) / 60000)
    : "—";
}
function tag(txt, css = "") {
  return `<span class="tag ${css}">${esc(txt)}</span>`;
}
function status(j) {
  return tag(
    j.error === "no changes"
      ? "Unchanged"
      : {
          success: "Complete",
          failed: "Failed",
          running: "Running",
          partial: "Partial",
          pending_thaw: "Retrieving",
        }[j.status] || j.status,
    j.status === "success" ? "ok" : j.status === "failed" ? "bad" : "wait",
  );
}
const source = (id) => state.sources.find((s) => s.id == id);
const policy = (id) => state.policies.find((p) => p.id == id);
const kind = (s) =>
  s.hostname === "Browser upload"
    ? "Upload"
    : { files: "Files", sqlite: "SQLite", mysql: "MySQL" }[s.kind];
const glyph = (s) =>
  ico(
    s.kind !== "files"
      ? "Database"
      : s.hostname === "Browser upload"
        ? "Upload"
        : "Folder",
  );
const btn = (action, text, icon = "", css = "", id = "") =>
  `<button type="button" data-act="${action}" data-id="${esc(id)}" class="${css}">${icon ? ico(icon) : ""}${text}</button>`;
const link = (dest, name, icon = "", css = "") =>
  `<a class="btn ${css}" href="#${dest}">${icon ? ico(icon) : ""}${name}</a>`;
const csv = (table, name = "Export CSV") =>
  `<a class="btn" href="/export/${table}">${ico("Download")}${name}</a>`;
function head(title, sub, actions = "") {
  return `<div class="heading"><div><h1>${title}</h1><p>${sub}</p></div><div class="actions">${actions}</div></div>`;
}
function panel(title, body, action = "", css = "") {
  return `<section class="panel ${css}"><div class="panelhead"><h2>${title}</h2>${action}</div>${body}</section>`;
}
function empty(title, desc, cta = "") {
  return `<div class="empty"><h3>${title}</h3><p>${desc}</p>${cta}</div>`;
}
function table(cols, rows, blank = "No entries yet") {
  return !rows.length
    ? empty(blank, "New entries will appear here.")
    : `<div class="scroll"><table><thead><tr>${cols.map((c) => "<th>" + c + "</th>").join("")}</tr></thead><tbody>${rows.map((cells) => "<tr>" + cells.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`;
}
function pair(name, value) {
  return `<div class="pairrow"><span>${name}</span><b>${value}</b></div>`;
}
function note(html) {
  return `<div class="note">${ico("CircleHelp")}<div>${html}</div></div>`;
}
function metric(title, value, caption) {
  return `<div><span>${title}</span><strong>${value}</strong><small>${caption}</small></div>`;
}
function notify(msg, bad = false) {
  let t = $("#toast");
  t.hidden = false;
  t.textContent = msg;
  t.className = bad ? "bad" : "";
  clearTimeout(timer);
  timer = setTimeout(() => (t.hidden = true), 6200);
}
async function api(path, form) {
  const r = await fetch(
    "/api/" + path,
    form
      ? { method: "POST", headers: { "X-CSRF-Token": token }, body: form }
      : {},
  );
  if (r.status === 401) {
    location.reload();
    throw Error("Please sign in");
  }
  if (!r.headers.get("content-type")?.includes("json"))
    throw Error("Request failed. Refresh the page and try again.");
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
function actions() {
  return (
    link("restore", "Restore", "ArchiveRestore") +
    btn("new", "Back up", "Plus", "primary")
  );
}
function chartPanel() {
  return panel(
    "Backup activity",
    `<div class="legend"><span>Data scanned</span><span>Uploaded</span></div><div class="chart"><canvas id="chart" aria-label="Daily backup volumes" role="img"></canvas></div>`,
    '<select id="window" aria-label="Chart date range"><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option></select>',
  );
}
function chart() {
  if (!$("#chart")) return;
  plot?.destroy();
  $("#window").value = chartDays;
  const days = Number($("#window").value),
    now = new Date(state.now);
  const dates = Array.from({ length: days }, (_, i) => {
    let d = new Date(now);
    d.setDate(now.getDate() - days + i + 1);
    return d;
  });
  const series = (key) =>
    dates.map((d) =>
      state.trend.reduce(
        (sum, v) =>
          sum +
          (new Date(v.at).toDateString() === d.toDateString() ? v[key] : 0),
        0,
      ),
    );
  const data = [series("source_bytes"), series("uploaded")];
  const config = {
    data: {
      labels: dates.map((d) => date(d, false)),
      datasets: ["Scanned", "Uploaded"].map((name, i) => ({
        label: name,
        data: data[i],
        backgroundColor: i ? "#2858ed" : "#b4c8fc",
        borderRadius: 3,
        maxBarThickness: 22,
        categoryPercentage: 0.76,
        barPercentage: 0.84,
      })),
    },
    type: "bar",
    options: {
      animation: false,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ctx.dataset.label + "  " + size(ctx.raw),
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { maxRotation: 0, maxTicksLimit: 7 },
        },
        y: {
          beginAtZero: true,
          border: { display: false },
          grid: { color: "#edf0f4" },
          ticks: { maxTicksLimit: 5, callback: size },
        },
      },
    },
  };
  Chart.defaults.font.family = "Plex, sans-serif";
  Chart.defaults.color = "#667184";
  plot = new Chart($("#chart"), config);
}
function regions() {
  const r = state.replication;
  let text = !r
    ? "AWS · see CloudWatch"
    : r.pending
      ? num(r.pending) + " pending"
      : r.completed
        ? "In sync"
        : "Idle";
  return panel(
    "Replication",
    `<div class="diagram"><img src="/static/link.svg" alt="Primary replicates to a separate store"><div class="regionlabels"><div>Primary<small>${esc(state.regions?.[0] || "Local")}</small></div><div>Replica<small>${esc(state.regions?.[1] || "Local")}</small></div></div></div>
 <div class="caption">${r ? "Both copies are on this device" : "S3 cross-region replication"}</div>`,
    tag(text, r?.pending ? "wait" : r?.completed ? "ok" : ""),
  );
}
function jobsTable(records, full = false) {
  return table(
    [
      "Source",
      "Backup type",
      "Started",
      "Uploaded",
      ...(full ? ["Duration", "Changed"] : []),
      "Status",
      "",
    ],
    records.map((j) => [
      `<button class="plain inline" data-act="detail" data-id="${j.id}">${glyph(source(j.source_id))}<b>${esc(j.source_name)}</b></button>`,
      `<span class="cap">${j.kind}</span>`,
      date(j.started_at),
      size(j.bytes_uploaded),
      ...(full ? [duration(j), j.files_changed + " of " + j.files_total] : []),
      status(j),
      j.manifest_key && !j.expired && j.status === "success"
        ? link("restore/" + j.source_id + "/" + j.id, "Restore", "", "textlink")
        : btn("detail", "Details", "", "textlink", j.id),
    ]),
    "No jobs yet",
  );
}
function overview() {
  const s = state.stats,
    protectedCount = state.sources.filter(
      (x) => x.point && !x.breach && !x.latest_failed,
    ).length;
  const saved = s.logical_bytes
    ? Math.max(0, 100 - (100 * s.uploaded_bytes) / s.logical_bytes)
    : 0;
  const issues = s.alerts_open + s.suspect;
  return (
    head(
      "Overview",
      "Backup and recovery status across all registered sources.",
      actions(),
    ) +
    (state.catalog_warning
      ? note("Catalogue copy failed. Check storage and run another backup.")
      : "") +
    (issues
      ? note(
          `Review ${s.alerts_open} open alerts and ${s.suspect} suspect chunks. <a href="#alerts">View alerts</a>`,
        )
      : "") +
    (!s.sources
      ? empty(
          "Protect your first source",
          "Register a folder or database for scheduled backups, or upload files once.",
          btn("source", "Register source", "Plus", "primary") +
            btn("upload", "Upload files", "Upload"),
        )
      : "") +
    '<section class="metrics">' +
    metric(
      "Sources on schedule",
      protectedCount + " <i>/ " + s.sources + "</i>",
      "Latest check within RPO",
    ) +
    metric(
      "Restore points",
      num(s.points),
      num(s.jobs_success) + " successful jobs",
    ) +
    metric(
      "Stored data",
      size(s.stored_bytes),
      num(s.chunks) + " unique chunks",
    ) +
    metric(
      "Transfer savings",
      s.logical_bytes ? num(Math.round(saved * 10) / 10) + "%" : "—",
      "Compared with full copies",
    ) +
    "</section>" +
    '<div class="two">' +
    chartPanel() +
    regions() +
    "</div>" +
    (s.sources ? coverage() : "") +
    panel(
      "Recent jobs",
      jobsTable(state.jobs.slice(0, 5)),
      link("jobs", "View all " + ico("ArrowRight"), "", "textlink"),
    )
  );
}
function sources() {
  return (
    head(
      "Sources",
      "Folders, databases and individual file uploads on this agent.",
      btn("upload", "Upload files", "Upload") +
        btn("source", "Add source", "Plus", "primary"),
    ) +
    panel(
      "Registered sources",
      table(
        ["Source", "Type", "Policy", "Last protected", "Exposure", ""],
        state.sources.map((s) => [
          `<b class="inline">${glyph(s)}${esc(s.name)}</b><small class="truncate" title="${esc(s.location)}">${esc(s.hostname)} · ${esc(s.location || "One-time")}</small>`,
          kind(s),
          s.hostname === "Browser upload"
            ? "One-time"
            : btn(
                "assign",
                esc(s.policy_name || "Manual") + " " + ico("ChevronDown"),
                "",
                "textlink",
                s.id,
              ),
          date(s.last_backup),
          s.point
            ? tag(elapsed(s.exposure_min), s.breach ? "bad" : "ok")
            : tag("No backup", "wait"),
          `<div class="inline">${s.hostname === "Browser upload" ? "" : btn("run", "Back up", "Play", "small", s.id)}${s.point ? link("restore/" + s.id, "Restore", "", "textlink") : ""}</div>`,
        ]),
        "No sources registered",
      ),
    ) +
    note(
      "Exposure estimates how much recent work you could lose. Local estimates include pending replication time. AWS replication latency is monitored separately in CloudWatch.",
    )
  );
}
function policies() {
  return (
    head(
      "Policies",
      "Set how often backups run and how long to keep each restore point.",
      btn("tick", "Check schedules", "RefreshCw") +
        btn("policy", "New policy", "Plus", "primary"),
    ) +
    panel(
      "Backup schedules",
      table(
        [
          "Policy",
          "Interval",
          "Full backup",
          "Retention",
          "RPO / RTO",
          "Status",
          "",
        ],
        state.policies.map((p) => [
          `<b>${esc(p.name)}</b><small>Tier ${p.tier}</small>`,
          elapsed(p.frequency_min),
          "Every " + p.full_every_days + " d",
          num(p.retention_days) + " d",
          elapsed(p.rpo_min) + " / " + elapsed(p.rto_min),
          tag(p.enabled ? "Active" : "Paused", p.enabled ? "ok" : ""),
          btn("policy", "Edit", "", "textlink", p.id),
        ]),
      ),
    ) +
    note(
      "RPO limits data loss. RTO limits downtime. The agent checks schedules every minute while it runs.",
    ) +
    panel(
      "Storage lifecycle",
      '<div class="rail">' +
        [
          ["Day 0", "Standard"],
          ["Day 30", "Standard-IA"],
          ["Day 90", "Glacier Flexible"],
          ["Day 365", "Deep Archive"],
        ]
          .map((x) => `<div><small>${x[0]}</small><b>${x[1]}</b></div>`)
          .join("") +
        "</div><p class='caption'>The latest point is kept for up to seven years. Storage locks can outlast a policy.</p>",
    )
  );
}
function jobs() {
  return (
    head(
      "Job history",
      "Inspect a run or restore its saved version.",
      csv("backup_jobs") + btn("new", "Back up", "Plus", "primary"),
    ) +
    panel(
      "Backup jobs",
      '<div id="jobtable">' + jobsTable(state.jobs, true) + "</div>",
      '<input type="search" id="filterjobs" placeholder="Filter source or status" aria-label="Filter jobs">',
    )
  );
}
function restorePage() {
  const s = state.sources.filter((s) => s.point);
  return (
    head(
      "Restore",
      "Recover a verified copy to a new folder. Original files stay in place.",
    ) +
    (s.length
      ? panel(
          "Choose a recovery point",
          `<div class="fields pad"><label>Source<select id="restoreSource">${s.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join("")}</select></label><label>Restore point<select id="point"></select></label></div>
 <div id="browse" class="pad"></div>`,
        )
      : empty(
          "No restore points",
          "Complete a backup to get started.",
          btn("new", "Back up", "Plus", "primary"),
        )) +
    panel(
      "Restore history",
      table(
        ["Job", "Requested", "Files", "Size", "Status", ""],
        state.restores.map((r) => [
          "#" + r.job_id,
          date(r.started_at),
          r.files_restored,
          size(r.bytes_restored),
          r.verified ? tag("Verified", "ok") : status(r),
          r.verified
            ? `<a class="btn small" href="/download/${r.id}">${ico("Download")}Download</a>` +
              btn("makekit", "Make kit", "", "small", r.id)
            : esc(r.detail || ""),
        ]),
      ),
      csv("restore_events"),
    )
  );
}
async function points(jid) {
  const sid = $("#restoreSource").value;
  const rows = await api("points/" + sid);
  if (!$("#point") || $("#restoreSource").value !== sid) return;
  $("#point").innerHTML = rows
    .map(
      (j) =>
        `<option value="${j.id}">#${j.id} · ${date(j.finished_at)} · ${j.kind} · ${size(j.bytes_source)}</option>`,
    )
    .join("");
  if (rows.some((j) => j.id == jid)) $("#point").value = jid;
  await browse();
}
async function browse() {
  const jid = $("#point").value;
  $("#browse").innerHTML = "Loading files…";
  const list = await api("files/" + jid);
  if (!$("#point") || $("#point").value !== jid) return;
  history.replaceState(
    null,
    "",
    "#restore/" + $("#restoreSource").value + "/" + jid,
  );
  files = list;
  selected = new Set();
  const folders = [
    ...new Set(
      files.flatMap((f) => {
        const p = f.path.split("/");
        return p
          .slice(0, -1)
          .map((_, i) => p.slice(0, i + 1).join("/"))
          .filter(Boolean);
      }),
    ),
  ];
  $("#browse").innerHTML =
    `<div class="toolbar"><div class="inline"><h3>${files.length} files</h3>${btn("compare", "Compare versions", "History", "small")}</div><input id="search" type="search" placeholder="Find a file" aria-label="Find a file"></div>
 <div class="toolbar"><select id="folder" aria-label="Filter folder"><option value="">All folders</option>${folders.map((f) => `<option value="${esc(f)}">${esc(f)}</option>`).join("")}</select>${btn("select", "Select visible")}</div>
 <div id="filelist"></div>
 <div class="toolbar"><select id="region" aria-label="Restore from"><option value="auto">Primary with fallback</option><option value="replica">Replica only</option></select><div class="actions">${btn("thaw", "Retrieve archive")}${btn("verify", "Verify", "ShieldCheck")}${btn("restore", "Restore all", "ArchiveRestore", "primary")}</div></div>
 <small>Restore all includes every file in this point. Use Select visible after filtering for a folder.</small>`;
  visibleFiles();
}
function visibleFiles(toggle = false) {
  const q = $("#search").value.toLowerCase(),
    folder = $("#folder").value;
  const matches = files.filter(
    (f) =>
      f.path.toLowerCase().includes(q) &&
      (!folder || f.path.startsWith(folder + "/")),
  );
  if (toggle) {
    const clear = matches.every((f) => selected.has(f.path));
    matches.forEach((f) =>
      clear ? selected.delete(f.path) : selected.add(f.path),
    );
  }
  $("#filelist").innerHTML =
    matches
      .map(
        (f) =>
          `<label class="file"><input type="checkbox" value="${esc(f.path)}" ${selected.has(f.path) ? "checked" : ""}><div><b>${esc(f.path.split("/").pop())}</b><small title="${esc(f.sha256)}">${esc(f.path)}</small></div><span>${size(f.size)}</span></label>`,
      )
      .join("") || "<p>No files match.</p>";
  updateSelection();
}
function updateSelection() {
  const b = $("#browse [data-act=restore]");
  b.innerHTML =
    ico("ArchiveRestore") +
    (selected.size ? "Restore " + selected.size + " selected" : "Restore all");
}

function dr() {
  return (
    head(
      "Disaster recovery",
      "Test a whole tier using only the secondary store.",
      csv("dr_drills"),
    ) +
    '<div class="two">' +
    panel(
      "Recovery drills",
      '<div class="pad">' +
        [1, 2, 3]
          .map(
            (t) =>
              `<div class="pairrow"><div><b>Tier ${t} · ${["Critical", "Business", "Archive"][t - 1]}</b><small>RPO ${elapsed(state.tier[t].rpo_min)} / RTO ${elapsed(state.tier[t].rto_min)}</small></div>${btn("drill", "Run drill", "Play", "small", t)}</div>`,
          )
          .join("") +
        "<p>Drills restore the latest point for every scheduled source in the tier. Temporary copies are removed after verification.</p></div>",
    ) +
    regions() +
    "</div>" +
    (state.mode === "local"
      ? note("Both copies are on this computer. Keep an independent backup on another device.")
      : note(
          "AWS failover uses the deployed Step Functions runbook. See the operator guide for cutover, monitoring and controlled failback.",
        )) +
    panel(
      "Recovery history",
      table(
        ["Exercise", "Started", "Data exposure", "Time taken", "Result", ""],
        state.drills.map((d) => [
          "Tier " +
            d.tier +
            " · " +
            (d.kind === "drill"
              ? "Replica drill"
              : d.kind === "scheduled"
                ? "Scheduled drill"
                : d.kind + " model"),
          date(d.started_at),
          elapsed(d.observed_rpo_min),
          elapsed(d.observed_rto_min),
          drillResult(d),
          btn("drinfo", "Stages", "", "textlink", d.id),
        ]),
      ),
    )
  );
}
function reports() {
  return (
    head(
      "Reports",
      "Measured backup volumes and an adjustable storage cost estimate.",
      csv("backup_jobs"),
    ) +
    '<div class="two">' +
    chartPanel() +
    panel(
      "Primary storage",
      state.classes
        ? '<div class="pad">' +
            Object.entries(state.classes)
              .map(([k, v]) =>
                pair(
                  {
                    STANDARD: "Standard",
                    STANDARD_IA: "Standard-IA",
                    GLACIER: "Glacier Flexible",
                    GLACIER_IR: "Glacier Instant",
                    DEEP_ARCHIVE: "Deep Archive",
                  }[k],
                  size(v.bytes),
                ),
              )
              .join("") +
            "<small>Includes version history, manifests and catalogue copies.</small></div>"
        : note("See S3 Storage Lens for live class usage."),
    ) +
    "</div>" +
    panel(
      "Cloud and tape costs",
      `<div class="pad"><form data-form="cost" class="fields"><label>Stored GB per region<input type="number" name="gb" value="10000" min="1" max="100000000" required></label><label>Months<input type="number" name="months" value="36" min="1" max="120" required></label><button>Calculate</button></form><div id="costs"></div><small>Illustrative USD rates. Assumes two regions, a 10 / 20 / 40 / 30% storage mix and $40 monthly overhead. Tape assumes $6,000 up front and $450 per month.</small></div>`,
    ) +
    panel(
      "Performance",
      table(
        [
          "Job",
          "Type",
          "Read",
          "Uploaded",
          "Time",
          "Read rate",
          "Reused chunks",
        ],
        state.jobs
          .filter((j) => j.status === "success")
          .map((j) => {
            const t = (new Date(j.finished_at) - new Date(j.started_at)) / 1000;
            return [
              "#" + j.id,
              j.kind,
              size(j.bytes_read),
              size(j.bytes_uploaded),
              duration(j),
              !t ? "—" : size(j.bytes_read / t) + "/s",
              j.chunks_dedup,
            ];
          }),
      ),
    )
  );
}
async function calc(params) {
  const c = await api("cost?" + params);
  if ($("#costs"))
    $("#costs").innerHTML =
      '<div class="metrics">' +
      metric("Cloud per month", money(c.monthly), "Both regions") +
      metric("Cloud total", money(c.cloud), c.months + " months") +
      metric("Tape total", money(c.tape), "Including equipment") +
      metric(
        "Modelled savings",
        num(c.saving) + "%",
        "Over " + c.months + " months",
      ) +
      "</div>";
}
function alerts() {
  return (
    head(
      "Alerts",
      "Failures, integrity checks and backup notifications.",
      btn("sample", "Verify sample", "ShieldCheck"),
    ) +
    panel(
      "Needs attention",
      table(
        ["Severity", "Received", "Event", ""],
        state.alerts
          .filter((a) => a.severity !== "info" && !a.acked)
          .map((a) => [
            tag(a.severity, a.severity === "critical" ? "bad" : "wait"),
            date(a.ts),
            esc(a.message),
            btn("ack", "Acknowledge", "", "textlink", a.id),
          ]),
        "No open warnings or errors",
      ),
    ) +
    panel(
      "Notifications",
      table(
        ["Time", "Category", "Message"],
        state.alerts
          .filter((a) => a.severity === "info" || a.acked)
          .map((a) => [
            date(a.ts),
            esc(a.kind.replaceAll("_", " ")),
            esc(a.message),
          ]),
      ),
    )
  );
}
function audit() {
  return (
    head(
      "Audit log",
      "Administrative actions and recovery activity.",
      csv("audit_log"),
    ) +
    panel(
      "Console events",
      table(
        ["Time", "Actor", "Action", "Details"],
        state.audit.map((a) => [
          date(a.ts),
          esc(a.actor),
          esc(a.action),
          esc(a.detail),
        ]),
      ),
      state.mode === "local" ? btn("trail", "Storage events", "Database") : "",
    )
  );
}
function guide() {
  return (
    head(
      "Quick guide",
      "Your console controls the agent on this computer.",
    ) +
    panel(
      "Back up and recover",
      '<div class="pad guide"><h3>1. Choose what to protect</h3><p>Use <a href="#sources">Sources</a> for a local or mounted folder, SQLite file or MySQL database. Upload files for a one-time backup.</p><h3>2. Choose when to protect it</h3><p>Assign a <a href="#policies">policy</a>. The first run reads everything. Incremental jobs recheck file hashes and process changes. Differential jobs compare with the last full backup. Keep the agent running for scheduled jobs.</p><h3>3. Check your copies</h3><p>Open <a href="#restore">Restore</a> to verify a point or recover selected files. A folder filter narrows what you see. Use Select visible to restore that folder. Download verified copies from Restore history.</p><h3>4. Test an outage</h3><p>Run a <a href="#dr">recovery drill</a> after replication finishes. A successful drill means the selected tier could be recovered from the replica.</p></div>',
    ) +
    panel(
      "Environment",
      '<div class="pad">' +
        pair(
          "Storage",
          state.mode === "aws"
            ? "AWS S3"
            : "Two local stores on this device",
        ) +
        pair("Catalogue", state.mysql ? "SQLite + SQL mirror" : "SQLite") +
        pair("Data directory", esc(state.location)) +
        pair("Last integrity check", date(state.verify?.ts)) +
        pair("Agent time", date(state.now)) +
        "</div>",
    ) +
    note(
      "Keep your recovery keys separate from your backups. See the AWS guide before using live storage. Both local copies can be lost with this computer.",
    )
  );
}
const routes = {
  overview,
  checks,
  sources,
  policies,
  jobs,
  restore: restorePage,
  dr,
  reports,
  alerts,
  audit,
  guide,
};
async function render() {
  const v = ++pageVersion;
  const [target, sid, jid] = location.hash.slice(1).split("/");
  route = Object.hasOwn(routes, target) ? target : "overview";
  document
    .querySelectorAll("aside a[href^='#']")
    .forEach((a) =>
      a.classList.toggle("current", a.getAttribute("href") === "#" + route),
    );
  $("#crumb").textContent =
    $("aside a.current")?.firstChild?.nextSibling?.textContent || "Overview";
  $("#alertcount").textContent = state.stats.alerts_open || "";
  document.body.classList.remove("open");
  plot?.destroy();
  page.innerHTML = routes[route]();
  if (route === "restore" && $("#restoreSource")) {
    if (source(sid)?.point) $("#restoreSource").value = sid;
    await points(jid);
  }
  if (route === "reports") await calc("gb=10000&months=36");
  if (v === pageVersion) chart();
}
function busy(text) {
  active = text;
  $("#busy").hidden = !text;
  $("#busy").textContent = text || "";
}
async function reload() {
  state = await api("state");
  busy(state.active);
  latest = state.last?.id || "";
  await render();
}
function modal(title, body, action = "", submit = "Save") {
  dialog.innerHTML =
    `<div class="panelhead"><h2>${esc(title)}</h2>${btn("close", ico("X"), "", "flat")}</div>` +
    (action
      ? `<form data-form="${action}" class="pad stack">${body}<div class="actions end">${btn("close", "Cancel")}<button class="primary">${submit}</button></div></form>`
      : '<div class="pad stack">' + body + "</div>");
  dialog
    .querySelector('[data-act="close"]')
    .setAttribute("aria-label", "Close");
  dialog.showModal();
}
const option = (id, name, cur) =>
  `<option value="${esc(id)}" ${id == cur ? "selected" : ""}>${esc(name)}</option>`;
const policiesSelect = (id) =>
  state.policies.map((p) => option(p.id, p.name, id)).join("");
const tierSelect = (t) =>
  [1, 2, 3]
    .map((i) => option(i, "Tier " + i + " · " + state.tier[i].name, t))
    .join("");
const hidden = (k, v) => `<input type="hidden" name="${k}" value="${esc(v)}">`;
const field = (title, key, value = "", args = "") =>
  `<label>${title}<input required name="${key}" value="${esc(value)}" ${args}></label>`;
const select = (title, key, values) =>
  `<label>${title}<select name="${key}">${values}</select></label>`;
function dbFields() {
  const k = dialog.querySelector("[name=kind]").value;
  $("#dbfields").innerHTML =
    k === "mysql"
      ? field("Server", "host", "127.0.0.1") +
        '<div class="fields">' +
        field("Port", "port", 3306, 'type="number"') +
        field("Database", "database") +
        "</div>" +
        field("MySQL user", "user") +
        field("Password variable", "password_env", "SNAPTHYR_MYSQL_PASSWORD") +
        "<small>Set this environment variable before starting Snapthyr. Install mysqldump on the agent.</small>"
      : field(
          k === "files" ? "Folder or file path" : "SQLite database path",
          "path",
          "",
          'placeholder="Absolute path on the agent"',
        ) +
        (k === "files"
          ? '<label>Exclude patterns (optional)<input name="excludes" placeholder="*.log, cache"></label>'
          : "");
}
async function submit(action, form = new FormData()) {
  const body = await api(action, form);
  dialog.close();
  if (body.queued) {
    busy("Processing request…");
    await poll();
  } else {
    notify(body.message);
    await reload();
  }
}
async function poll() {
  const r = await api("status");
  if (r.active) {
    busy(r.active);
    return;
  }
  if (r.last && r.last.id !== latest) {
    latest = r.last.id;
    notify(r.last.text, !r.last.ok);
    const restored = r.last.ok && r.last.text.startsWith("Restore #");
    await reload();
    if (restored && route === "restore")
      page.lastElementChild.scrollIntoView({ block: "start" });
  } else if (active) {
    await reload();
  }
}
function showError(e) {
  if (dialog.open) {
    dialog.querySelector(".error")?.remove();
    let p = document.createElement("p");
    p.className = "error";
    p.textContent = e.message;
    dialog.querySelector(".stack").prepend(p);
  } else notify(e.message, true);
}

async function click(a, id) {
  const s = source(id);
  if (
    [
      "compare",
      "openkit",
      "makekit",
      "keyfile",
      "interval",
      "checkmain",
      "checkcopy",
    ].includes(a)
  )
    return recoveryAction(a, id);
  if (a === "menu") {
    document.body.classList.toggle("open");
    return;
  }
  if (a === "close") {
    dialog.close();
    return;
  }
  if (a === "reload") {
    await reload();
    notify("Catalogue refreshed");
    return;
  }
  if (a === "select") {
    visibleFiles(true);
    return;
  }
  if (a === "new")
    return modal(
      "Back up",
      "<p>Choose a source for a scheduled or one-time backup.</p>" +
        (state.sources.some((x) => x.hostname !== "Browser upload")
          ? btn("run", "Back up a registered source", "Play", "primary")
          : "") +
        btn("source", "Register a folder or database", "FolderPlus") +
        btn("upload", "Upload files once", "Upload"),
    );
  if (a === "run")
    return modal(
      "Run backup",
      select(
        "Source",
        "source",
        state.sources
          .filter((x) => x.hostname !== "Browser upload")
          .map((x) => option(x.id, x.name, id))
          .join(""),
      ) +
        select(
          "Backup type",
          "kind",
          '<option value="">Automatic</option><option value="full">Full</option><option value="incremental">Incremental</option><option value="differential">Differential</option>',
        ) +
        note(
          "Automatic runs follow the assigned policy. Only new chunks are uploaded.",
        ),
      "backup",
      "Back up now",
    );
  if (a === "upload")
    return modal(
      "Upload files",
      field("Name this backup", "name") +
        '<label class="drop">Choose files<input required type="file" name="files" multiple></label><small>Up to 100 files and 256 MiB per batch. Files are stored through the encrypted backup pipeline.</small>',
      a,
      "Upload and back up",
    );
  if (a === "source") {
    modal(
      "Register source",
      field("Source name", "name") +
        select(
          "Type",
          "kind",
          '<option value="files">Folder or file</option><option value="sqlite">SQLite</option><option value="mysql">MySQL</option>',
        ) +
        '<div id="dbfields" class="stack"></div>' +
        select("Policy", "policy", policiesSelect(2)),
      a,
      "Register source",
    );
    dbFields();
    return;
  }
  if (a === "assign")
    return modal(
      "Schedule · " + s.name,
      hidden("source", id) +
        select(
          "Policy",
          "policy",
          option(0, "Manual only", s.policy_id) + policiesSelect(s.policy_id),
        ),
      a,
    );
  if (a === "policy") {
    const p = policy(id);
    return modal(
      p ? "Edit policy" : "New policy",
      hidden("id", id) +
        field("Policy name", "name", p?.name, p ? "readonly" : "") +
        select("Recovery tier", "tier", tierSelect(p?.tier || 2)) +
        field(
          "Run every (minutes)",
          "interval",
          p?.frequency_min || 720,
          'type="number" min="1" max="43200"',
        ) +
        '<div class="fields">' +
        field(
          "Full every (days)",
          "full",
          p?.full_every_days || 7,
          'type="number" min="1" max="365"',
        ) +
        field(
          "Retain for (days)",
          "days",
          p?.retention_days || 2555,
          'type="number" min="1" max="2555"',
        ) +
        '</div><label class="inline"><input type="checkbox" name="enabled" ' +
        (!p || p.enabled ? "checked" : "") +
        "> Enable scheduled backups</label>" +
        note(
          "Shortening retention expires older restore points at the next check. This applies to every assigned source.",
        ),
      a,
    );
  }
  if (a === "detail") {
    const j = state.jobs.find((x) => x.id == id);
    return modal(
      "Backup #" + id,
      pair("Source", esc(j.source_name)) +
        pair("Started", date(j.started_at)) +
        pair("Duration", duration(j)) +
        pair("Files changed", j.files_changed + " of " + j.files_total) +
        pair("Read", size(j.bytes_read)) +
        pair("Uploaded", size(j.bytes_uploaded)) +
        pair("New / reused chunks", j.chunks_new + " / " + j.chunks_dedup) +
        pair("Status", j.expired ? "Expired" : status(j)) +
        (j.error ? note(esc(j.error)) : "") +
        (j.manifest_key && !j.expired
          ? link(
              "restore/" + j.source_id + "/" + j.id,
              "Open restore point",
              "ArchiveRestore",
              "primary",
            )
          : ""),
    );
  }
  if (a === "drinfo") {
    const d = state.drills.find((x) => x.id == id);
    return modal(
      "Exercise #" + id,
      pair("RPO target", elapsed(d.target_rpo_min)) +
        pair("RTO target", elapsed(d.target_rto_min)) +
        Object.entries(JSON.parse(d.stages))
          .map(([k, v]) => pair(esc(k.replaceAll("_", " ")), elapsed(v)))
          .join("") +
        note(esc(d.detail || "No further details were recorded.")),
    );
  }
  if (a === "trail") {
    const t = await api("trail");
    return modal(
      "Local storage events",
      table(
        ["Time", "Action", "Decision"],
        t.map((r) => [
          date(r.ts),
          esc(r.action),
          tag(r.allowed ? "Allow" : "Deny", r.allowed ? "ok" : "bad"),
        ]),
      ),
    );
  }
  const f = new FormData();
  if (a === "ack") f.set("id", id);
  if (a === "drill") f.set("tier", id);
  if (["restore", "verify", "thaw"].includes(a)) {
    f.set("job", $("#point").value);
    f.set("region", $("#region").value);
    selected.forEach((p) => f.append("path", p));
  }
  await submit(a, f);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (b) click(b.dataset.act, b.dataset.id).catch(showError);
});
document.addEventListener("submit", async (e) => {
  const form = e.target;
  if (!form.dataset.form) return;
  e.preventDefault();
  const data = new FormData(form);
  if (form.dataset.form === "cost")
    return calc(new URLSearchParams(data)).catch(showError);
  e.submitter.disabled = true;
  try {
    if (["makekit", "openkit"].includes(form.dataset.form))
      return await kitDownload(form.dataset.form, data);
    if (
      form.dataset.form === "policy" &&
      data.get("id") &&
      Number(data.get("days")) < policy(data.get("id")).retention_days
    ) {
      if (
        !confirm(
          "Shorter retention can expire older restore points for every source using this policy. Continue?",
        )
      )
        return;
      data.set("confirm", "yes");
    }
    await submit(form.dataset.form, data);
  } catch (err) {
    showError(err);
  } finally {
    e.submitter.disabled = false;
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "filterjobs")
    $("#jobtable").innerHTML = jobsTable(
      state.jobs.filter((j) =>
        (j.source_name + " " + j.kind + " " + j.status + " #" + j.id)
          .toLowerCase()
          .includes(e.target.value.toLowerCase()),
      ),
      true,
    );
  if (e.target.id === "search") visibleFiles();
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.id === "restoreSource") points().catch(showError);
  if (el.id === "point") browse().catch(showError);
  if (el.id === "window") {
    chartDays = el.value;
    chart();
  }
  if (el.closest("#dbfields")) return;
  if (el.id === "folder") visibleFiles();
  if (el.closest("#filelist")) {
    el.checked ? selected.add(el.value) : selected.delete(el.value);
    updateSelection();
  }
  if (el.name === "kind" && $("#dbfields")) dbFields();
});
window.addEventListener("hashchange", () => {
  dialog.close();
  window.scrollTo(0, 0);
  reload().catch(showError);
});
reload().catch(showError);
setInterval(() => {
  if (active) poll().catch(showError);
}, 900);
setInterval(() => {
  if (
    !active &&
    !dialog.open &&
    !document.hidden &&
    ["overview", "alerts", "dr", "sources"].includes(route) &&
    !$("#window")?.matches(":focus")
  )
    reload().catch(showError);
}, 30000);

// Evidence is tied to the exact recovery point and storage location.
function receipt(source, store) {
  const r = source.receipts[store];
  if (!r) return tag("Unchecked", "neutral");
  const stale = Date.parse(state.now) - Date.parse(r.checked_at) > 7 * 86400000;
  const label = r.failed
    ? "Failed"
    : r.skipped
      ? "Archived"
      : stale
        ? "Recheck"
        : "Verified";
  return (
    tag(label, r.failed ? "bad" : label === "Verified" ? "ok" : "wait") +
    "<small>" +
    date(r.checked_at) +
    " · " +
    num(r.checked) +
    " read</small>"
  );
}
function currentReplica(s) {
  const r = s.receipts.replica;
  return (
    r &&
    !r.failed &&
    !r.skipped &&
    Date.parse(state.now) - Date.parse(r.checked_at) <= 7 * 86400000
  );
}
function coverage() {
  const checked = state.sources.filter(currentReplica).length;
  const local = state.mode === "local";
  const storage = local
    ? "Both stores share this computer. Keep a recovery kit on a separate device."
    : "Check replication lag in CloudWatch. Each verification reads stored objects and may incur charges.";
  return (
    '<section class="coverage"><div>' +
    ico("ShieldCheck") +
    "<div><strong>" +
    checked +
    " of " +
    state.sources.length +
    " latest replicas checked in the past 7 days</strong><small>" +
    storage +
    "</small></div></div>" +
    link("checks", "Recovery checks", "ArrowRight", "small") +
    "</section>"
  );
}
function checks() {
  const buttons = (s) =>
    s.point
      ? '<div class="inline">' +
        btn("checkmain", "Check primary", "", "small", s.point) +
        btn("checkcopy", "Check replica", "", "small", s.point) +
        "</div>"
      : "";
  return (
    head(
      "Recovery checks",
      "Each check reads the latest manifest and every available chunk from one store.",
    ) +
    panel(
      "Latest restore points",
      table(
        ["Source", "Point", "Primary", "Replica", "Verify contents"],
        state.sources.map((s) => [
          esc(s.name),
          s.point
            ? link(
                "restore/" + s.id + "/" + s.point,
                "#" + s.point,
                "",
                "textlink",
              )
            : "None",
          receipt(s, "primary"),
          receipt(s, "replica"),
          buttons(s),
        ]),
      ),
    ) +
    note(
      "A new point starts unchecked. Archived chunks need retrieval. A sample does not count as a full check. Recheck after a repair.",
    ) +
    panel(
      "Scheduled replica drills",
      '<div class="pad"><p>Restore a whole tier to a temporary folder and check SQLite databases. The first drill runs at the next schedule check. Allow disk space for a full restore. ' +
        "Keep Snapthyr running. Storage reads may incur fees." +
        "</p>" +
        [1, 2, 3]
          .map(
            (n) =>
              '<div class="pairrow"><b>Tier ' +
              n +
              " · " +
              esc(state.tier[n].name) +
              "</b>" +
              btn(
                "interval",
                { 0: "Off", 1: "Daily", 7: "Weekly", 30: "Every 30 days" }[
                  state.schedules[n]
                ],
                "ChevronDown",
                "small",
                n,
              ) +
              "</div>",
          )
          .join("") +
        "</div>",
      link("dr", "Recovery history", "History", "textlink"),
    ) +
    panel(
      "Offline recovery kits",
      '<div class="pad"><p>Restore files, then choose <b>Make kit</b> in Restore history. Save the age identity file separately from the encrypted ZIP. Each kit holds up to 128 MiB including ZIP metadata.</p>' +
        btn("openkit", "Open encrypted kit", "ArchiveRestore") +
        "</div>",
      link("restore", "Restore files", "ArchiveRestore", "textlink"),
    )
  );
}
function drillResult(d) {
  if (d.status !== "success" || d.kind === "failback") return status(d);
  if (d.observed_rto_min == null || d.observed_rpo_min == null)
    return tag("Unknown", "wait");
  if (
    d.observed_rto_min > d.target_rto_min ||
    d.observed_rpo_min > d.target_rpo_min
  )
    return tag("Target missed", "wait");
  return tag("Within targets", "ok");
}
async function comparePoint() {
  const id = $("#point").value;
  const data = await api("compare/" + id);
  if (!data.previous)
    return modal(
      "First retained point",
      "<p>There is no earlier version for this source.</p>",
    );
  const body = Object.entries(data.groups)
    .map(
      ([name, g]) =>
        "<section><h3>" +
        name +
        " · " +
        num(g.count) +
        "</h3><div class='difflist'>" +
        g.paths.map((p) => "<code>" + esc(p) + "</code>").join("") +
        (g.count > 80 ? "<small>Showing the first 80 paths.</small>" : "") +
        "</div></section>",
    )
    .join("");
  modal(
    "Changes from #" + data.previous + " to #" + id,
    body +
      note(
        "Compared by saved file hashes. Removed files are available in the earlier point.",
      ) +
      link(
        "restore/" + $("#restoreSource").value + "/" + data.previous,
        "Browse #" + data.previous,
        "History",
        "primary",
      ),
  );
}
function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function kitDownload(action, form) {
  const create = action === "makekit";
  const response = await fetch(
    create ? "/kit/" + Number(form.get("restore")) : "/kit/open",
    {
      method: "POST",
      headers: { "X-CSRF-Token": token },
      body: form,
    },
  );
  if (!response.ok) {
    const reason = await response.json().catch(() => ({}));
    throw Error(
      reason.error ||
        "Kit request failed. Check the file size and sign in again.",
    );
  }
  saveBlob(
    await response.blob(),
    create
      ? "Snapthyr-" + form.get("recipient").slice(-10) + ".zip.age"
      : "Snapthyr-recovered.zip",
  );
  dialog.close();
  notify(
    create
      ? "Store the encrypted kit separately from its identity file."
      : "ZIP recovered. Inspect it before extracting.",
  );
}
async function recoveryAction(action, id) {
  if (action === "compare") return comparePoint();
  if (action === "interval")
    return modal(
      "Tier " + id + " replica drills",
      hidden("tier", id) +
        select(
          "Frequency",
          "days",
          [
            [0, "Off"],
            [1, "Daily"],
            [7, "Weekly"],
            [30, "Every 30 days"],
          ]
            .map(([k, v]) => option(k, v, state.schedules[id]))
            .join(""),
        ) +
        note(
          "The first run starts at the next schedule check. Drills temporarily write a full plaintext copy.",
        ),
      "drill_schedule",
    );
  if (action === "checkmain" || action === "checkcopy") {
    const f = new FormData();
    f.set("job", id);
    f.set("region", action === "checkcopy" ? "replica" : "auto");
    return submit("verify", f);
  }
  if (action === "makekit")
    return modal(
      "Make an offline kit",
      hidden("restore", id) +
        "<p>Generate a key file or paste an existing age public key. Keep the private key offline. Anyone with the key and kit can read these files.</p>" +
        btn("keyfile", "Generate and save key file", "Download") +
        field(
          "Public key",
          "recipient",
          "",
          "placeholder='age1…' autocomplete=off pattern='age1[a-z0-9]+'",
        ) +
        '<label class="inline"><input type="checkbox" required>I saved the matching key separately.</label>' +
        note(
          "Up to 128 MiB including ZIP metadata. Snapthyr cannot recover a lost key.",
        ),
      "makekit",
      "Download kit",
    );
  if (action === "keyfile") {
    const data = await api("recovery-key", new FormData());
    if (!dialog.open || !$("#dialog [name=recipient]")) return;
    $("#dialog [name=recipient]").value = data.recipient;
    $("#dialog input[type=checkbox]").checked = false;
    saveBlob(
      new Blob([data.secret], { type: "text/plain" }),
      "Snapthyr-" + data.recipient.slice(-10) + ".key",
    );
    return;
  }
  if (action === "openkit")
    return modal(
      "Open encrypted kit",
      '<label>Encrypted ZIP<input type="file" name="kit" required accept=".age"></label><label>Matching key file<input type="file" name="key" required></label>' +
        note(
          "Decryption runs on this computer. The resulting ZIP contains plaintext files. Open only kits you trust.",
        ),
      "openkit",
      "Recover ZIP",
    );
}
