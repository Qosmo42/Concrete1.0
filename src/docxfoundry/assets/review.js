"use strict";
const $ = (id) => document.getElementById(id);
const report = JSON.parse($("data").textContent);
$("data").remove();
const pages = report.pages,
  n = pages.length,
  comparison = report.comparison;
const compact = matchMedia("(max-width:920px)");
const mobile = matchMedia("(max-width:630px)");
const text = {
  pages: ["Pages", "页面"],
  review: ["Layout review", "版面复核"],
  one: ["Single", "单页"],
  two: ["Spread", "双页"],
  compare: ["Compare", "前后对照"],
  guides: ["Guides", "参考线"],
  json: ["Export JSON", "导出 JSON"],
  rail: ["Toggle pages", "显示或隐藏页面"],
  panel: ["Toggle inspector", "显示或隐藏检查结果"],
  theme: ["Change theme", "切换主题"],
  focus: ["Focus view (F)", "专注模式 (F)"],
  less: ["Zoom out", "缩小"],
  more: ["Zoom in", "放大"],
  fit: ["Fit", "适应窗口"],
  prev: ["Previous (←)", "上一页 (←)"],
  next: ["Next (→)", "下一页 (→)"],
  target: ["Target", "规定位置"],
  actual: ["Deviation", "实际偏移"],
  findings: ["Findings", "待复核项"],
  jump: ["Go to page", "跳至页码"],
  pass: ["Selected checks passed", "所选项目均通过"],
  issues: ["Review required", "发现偏差"],
  incomplete: ["Manual review required", "需人工复核"],
  header: ["Running head", "页眉"],
  footer: ["Page number", "页码"],
  paper: ["Paper size", "纸张尺寸"],
  bounds: ["Body bounds", "正文边界"],
  "bounds.left": ["Left overflow", "左侧越界"],
  "bounds.right": ["Right overflow", "右侧越界"],
  "bounds.top": ["Top overflow", "上方越界"],
  "bounds.bottom": ["Bottom overflow", "下方越界"],
  anchor: ["Body alignment", "正文对齐"],
  "anchor.x": ["Body offset", "正文起点偏移"],
  "anchor.missing": ["No body text", "未找到正文"],
  "header.size": ["Header font size", "页眉字号"],
  "header.font": ["Header typeface", "页眉字体"],
  "header.rule": ["Header rule", "页眉横线"],
  "header.text": ["Header mismatch", "页眉不符"],
  "footer.text": ["Page label mismatch", "页码不符"],
  "paper.width": ["Page width", "纸张宽度"],
  "paper.height": ["Page height", "纸张高度"],
  "body.missing": ["Missing body pages", "缺少正文页"],
  "header.missing": ["Missing header pages", "缺少页眉页"],
  manual: ["No extractable text", "无可提取文字"],
  all: ["All findings", "全部问题"],
  prior: ["Earlier", "修改前"],
  now: ["Current", "当前"],
  close: ["Close", "关闭"],
  at: ["Page", "第"],
  good: ["No findings", "未发现异常"],
  new: ["New", "新增"],
  persistent: ["Still present", "仍有偏差"],
  unpaired: ["Not comparable", "无法对照"],
  absent: ["No matching page", "无对应页"],
  bookmarks: ["PDF bookmarks", "PDF 书签"],
  "bookmark.target": ["Missing or ambiguous bookmark", "书签缺失或重名"],
  "bookmark.page": ["Bookmark destination", "书签目标页"],
  "bookmark.recto": ["Start on a right-hand page", "应从右页开始"],
  checks: ["Checked in this PDF", "本次检查范围"],
  privacy: [
    "Page images are embedded in this file. Treat it like the original PDF.",
    "此文件包含完整页面图像，请按原稿的保密要求保存。",
  ],
  observed: ["Measured", "实测"],
  wanted: ["Expected", "要求"],
  position: ["Text origin", "正文起点"],
  lang: ["Switch language", "切换语言"],
};
let zh =
  location.hash.includes("lang=zh") ||
  (!location.hash.includes("lang=en") && navigator.language.startsWith("zh"));
const t = (k) => text[k]?.[+zh] ?? k;
const pageName = (p) => (zh ? "第 " + p + " 页" : "Page " + p);
const icons = {
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
  one: "M5 3h14v18H5z",
  two: "M2 4h8v16H2zM14 4h8v16h-8z",
  compare: "M9 5H3v14h6M15 5h6v14h-6M12 2v20M6 12h12M8 10l-2 2 2 2M16 10l2 2-2 2",
  rail: "M2 4h20v16H2zM9 4v16M5 8h1M5 12h1M5 16h1",
  panel: "M2 4h20v16H2zM15 4v16",
  guide: "M3 6h18M3 18h18M7 3v18M17 3v18",
  focus: "M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6",
  save: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  moon: "M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10",
  check: "M21 12a9 9 0 1 1-3-6.7M8 11l4 4 9-10",
  bad: "M12 8v5m0 4v.1M12 3l10 17H2z",
  close: "M6 6l12 12M6 18 18 6",
};
function svg(name) {
  const ns = "http://www.w3.org/2000/svg",
    node = document.createElementNS(ns, "svg"),
    path = document.createElementNS(ns, "path");
  node.setAttribute("viewBox", "0 0 24 24");
  node.setAttribute("aria-hidden", "true");
  path.setAttribute("d", icons[name]);
  node.append(path);
  return node;
}
function add(parent, tag, value = "", cls = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = value;
  parent.append(node);
  return node;
}
function press(id, enabled) {
  $(id).setAttribute("aria-pressed", String(enabled));
}
const missing = report.unmeasured.map((page) => ({ code: "manual", page }));
const findings = [...report.issues, ...missing].sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
const failed = new Set(findings.map((i) => i.page).filter(Boolean));
const shifted = new Set(report.issues.filter((i) => i.code === "anchor.x").map((i) => i.page));
const issueCounts = new Map(),
  rowsByPage = new Map();
for (const issue of findings) {
  const category = issue.code.split(".")[0];
  issueCounts.set(category, (issueCounts.get(category) || 0) + 1);
}
let cur = 0,
  mode = mobile.matches ? "one" : "two",
  zoom = 1,
  guides = true;
let active = [],
  marked = [];
const thumbs = [],
  body = document.body;
const imageURL = (p) => "data:image/jpeg;base64," + p.thumbnail;
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const img = entry.target;
      img.src = imageURL(pages[Number(img.dataset.index)]);
      observer.unobserve(img);
    }
  },
  { root: $("pages"), rootMargin: "160px" },
);
function init() {
  document.querySelectorAll("[data-icon]").forEach((b) => b.prepend(svg(b.dataset.icon)));
  $("file").textContent = report.file;
  $("name").textContent = report.profile;
  document.title = report.file + " · DocxFoundry";
  $("count").textContent = "/ " + n;
  $("size").textContent = n;
  $("jump").max = n;
  $("compare").hidden = !comparison;
  for (const [index, p] of pages.entries()) {
    const b = add($("pages"), "button", "", "thumb" + (failed.has(p.page) ? " alert" : ""));
    b.dataset.index = index;
    const img = add(b, "img");
    img.alt = "";
    img.style.aspectRatio = p.width_mm + "/" + p.height_mm;
    img.dataset.index = index;
    add(b, "span", p.page);
    observer.observe(img);
    thumbs.push(b);
  }
  $("pages").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (compact.matches) body.classList.add("hide-rail");
    show(Number(b.dataset.index));
  };
}
function translate() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  document.querySelectorAll("[data-label]").forEach((el) => (el.textContent = t(el.dataset.label)));
  for (const b of document.querySelectorAll("button[id],#jump,#filter")) {
    b.title = t(b.id === "filter" ? "findings" : b.id);
    b.setAttribute("aria-label", b.title);
  }
  $("lang").textContent = zh ? "EN" : "ZH";
  $("state").replaceChildren(svg(report.status === "pass" ? "check" : "bad"), t(report.status));
  $("state").classList.toggle("alert", report.status !== "pass");
  $("progress").replaceChildren();
  add($("progress"), "div").style.width = (n ? (100 * (n - failed.size)) / n : 0) + "%";
  $("outcome").textContent = zh
    ? `已测 ` + n + " 页 · " + failed.size + " 页待复核"
    : n + " pages checked · " + failed.size + " to review";
  if (comparison) {
    const c = comparison;
    $("changes").textContent = zh
      ? "正文匹配 " +
        c.matched +
        " 页，其中 " +
        c.moved.length +
        " 页移动。消除 " +
        c.resolved.length +
        " 项，新增 " +
        c.new +
        " 项，持续 " +
        c.persistent +
        " 项。"
      : c.matched +
        " matched by content · " +
        c.moved.length +
        " moved. " +
        c.resolved.length +
        " resolved, " +
        c.new +
        " new, " +
        c.persistent +
        " persistent.";
    $("changes").title = c.file;
  }
  $("checks").replaceChildren();
  add($("checks"), "h2", t("checks"));
  for (const code of report.checks) {
    const count = issueCounts.get(code) || 0;
    const line = add($("checks"), "div", t(code), count ? "line alert" : "line");
    add(line, "small", count || "");
    line.append(svg(count ? "bad" : "check"));
  }
  $("total").textContent = findings.length;
  const resolved = $("resolved");
  resolved.replaceChildren();
  if (comparison) {
    const c = comparison;
    for (const [name, ids] of [
      [zh ? "新版未配对" : "Unmatched current pages", c.added_pages],
      [zh ? "旧版未配对" : "Unmatched earlier pages", c.removed_pages],
      [zh ? "旧版未测量" : "Earlier pages without text", c.unmeasured],
    ]) {
      if (ids.length) add(resolved, "p", name + " · " + ids.join(", "));
    }
    for (const move of c.moved) {
      const item = add(
        resolved,
        "button",
        pageName(move.baseline_page) + " → " + pageName(move.page),
        "item moved",
      );
      item.onclick = () => {
        if (compact.matches) body.classList.add("hide-panel");
        cur = move.page - 1;
        setMode("compare");
      };
    }
    if (c.resolved.length) add(resolved, "h2", zh ? "已消除的偏差" : "Resolved findings");
    for (const issue of c.resolved) {
      const item = add(resolved, "button", pageName(issue.page) + " · " + t(issue.code), "item fixed");
      item.onclick = () => {
        if (compact.matches) body.classList.add("hide-panel");
        cur = issue.page - 1;
        setMode("compare");
      };
    }
  }
  resolved.hidden = !resolved.childElementCount;
  const filter = $("filter"),
    old = filter.value || "all";
  filter.replaceChildren();
  for (const key of ["all", ...issueCounts.keys()]) add(filter, "option", t(key)).value = key;
  filter.value = old;
  filter.hidden = issueCounts.size < 2;
  renderIssues();
}
function renderIssues() {
  const list = $("issues"),
    key = $("filter").value;
  list.replaceChildren();
  rowsByPage.clear();
  marked = [];
  for (const issue of findings) {
    if (key !== "all" && issue.code.split(".")[0] !== key) continue;
    const item = add(
      list,
      "button",
      (issue.page ? pageName(issue.page) + " · " : "") + t(issue.code),
      "item",
    );
    if (issue.expected != null) {
      const unit = typeof issue.expected === "number" && issue.page ? " mm" : "";
      add(
        item,
        "small",
        t("wanted") +
          " " +
          issue.expected +
          unit +
          " · " +
          t("observed") +
          " " +
          (issue.actual ?? "—") +
          (issue.actual != null ? unit : ""),
      );
    }
    if (issue.overrun_mm)
      add(item, "small", (zh ? "越界 " : "Overflow ") + issue.overrun_mm + " mm · " + issue.kind);
    if (issue.change) add(item, "small", t(issue.change));
    if (issue.page) {
      if (!rowsByPage.has(issue.page)) rowsByPage.set(issue.page, []);
      rowsByPage.get(issue.page).push(item);
      item.onclick = () => {
        if (compact.matches) body.classList.add("hide-panel");
        show(issue.page - 1);
      };
    } else item.disabled = true;
  }
  if (!findings.length) add(list, "small", t("good"));
}
function sheet(p, label, wrong) {
  const f = add($("sheets"), "figure");
  const sheet = add(f, "div", "", "sheet" + (zoom > 1 ? " zoomed" : ""));
  if (p) {
    sheet.dataset.ratio = p.width_mm / p.height_mm;
    const img = add(sheet, "img");
    img.alt = label;
    img.src = imageURL(p);
    if (guides && p.expected_mm != null) {
      add(sheet, "i").style.left = (p.expected_mm * 100) / p.width_mm + "%";
      if (wrong && p.x_mm != null)
        add(sheet, "i", "", "actual").style.left = (p.x_mm * 100) / p.width_mm + "%";
    }
    if (guides)
      for (const hit of p.overflows || []) {
        const [x, y, r, b] = hit.box_mm;
        const el = add(sheet, "span", "", "overflow-box");
        el.title = t(hit.code) + " · " + hit.overrun_mm + " mm";
        Object.assign(el.style, {
          left: (x * 100) / p.width_mm + "%",
          top: (y * 100) / p.height_mm + "%",
          width: ((r - x) * 100) / p.width_mm + "%",
          height: ((b - y) * 100) / p.height_mm + "%",
        });
      }
    sheet.onclick = () => {
      if (mode !== "compare") {
        cur = p.page - 1;
        if (mode === "two") {
          mode = "one";
          zoom = 1;
        } else zoom = zoom > 1 ? 1 : 1.6;
      } else zoom = zoom > 1 ? 1 : 1.6;
      show(cur);
    };
  } else {
    sheet.classList.add("empty");
    sheet.textContent = t("absent");
    sheet.dataset.ratio = pages[cur].width_mm / pages[cur].height_mm;
  }
  add(f, "figcaption", label);
}
function layout() {
  const area = $("canvas"),
    sheets = Array.from($("sheets").querySelectorAll(".sheet"));
  if (!sheets.length) return;
  const width = area.clientWidth - (mobile.matches ? 20 : 48);
  const height = area.clientHeight - (mobile.matches ? 20 : 48);
  const gap = (sheets.length - 1) * (mobile.matches ? 8 : 18);
  const ratios = sheets.map((el) => Number(el.dataset.ratio));
  const across = Math.min(height - 29, (width - gap) / ratios.reduce((a, b) => a + b));
  const down = Math.min((height - gap) / sheets.length - 29, width / Math.max(...ratios));
  const stack = mobile.matches && mode === "compare" && down > across;
  $("sheets").style.flexDirection = stack ? "column" : "row";
  const scale = zoom * Math.max(1, stack ? down : across);
  for (const el of sheets) {
    el.style.height = scale + "px";
    el.style.width = scale * Number(el.dataset.ratio) + "px";
  }
}
function show(index) {
  if (index !== cur) $("canvas").scrollTo(0, 0);
  cur = Math.max(0, Math.min(n - 1, index));
  const start = mode === "two" ? cur - (cur % 2) : cur;
  const selected = pages.slice(start, start + (mode === "two" ? 2 : 1));
  $("jump").value = cur + 1;
  $("sheets").replaceChildren();
  $("measures").replaceChildren();
  $("prev").disabled = start === 0;
  $("next").disabled = start + selected.length >= n;
  for (const e of active) {
    e.dataset.visible = false;
    e.removeAttribute("aria-current");
  }
  active = selected.map((p) => thumbs[p.page - 1]);
  for (const el of active) el.dataset.visible = true;
  const thumb = thumbs[cur];
  thumb.setAttribute("aria-current", "page");
  thumb.scrollIntoView({ block: "nearest" });
  marked.forEach((b) => b.removeAttribute("aria-current"));
  marked = rowsByPage.get(cur + 1) || [];
  marked.forEach((b) => b.setAttribute("aria-current", "true"));
  const current = pages[cur];
  $("paper").textContent = current.width_mm + " × " + current.height_mm + " mm";
  if (mode === "compare") {
    const old = current.baseline;
    sheet(
      old,
      old ? t("prior") + " · " + pageName(old.page) : t("absent"),
      old && Math.abs(old.x_mm - old.expected_mm) > report.tolerance_mm,
    );
  }
  function measure(label, p, off) {
    if (p?.expected_mm == null) return;
    const line = add($("measures"), "div", label, "measure" + (off ? " alert" : ""));
    add(line, "strong", p.x_mm == null ? "—" : p.x_mm.toFixed(2) + " mm");
    add(line, "small", "/ " + p.expected_mm);
  }
  if (current.expected_mm != null || selected.some((p) => p.expected_mm != null)) {
    add($("measures"), "h2", t("position") + " · ±" + report.tolerance_mm + " mm");
  }
  if (mode === "compare")
    measure(
      t("prior"),
      current.baseline,
      current.baseline &&
        Math.abs(current.baseline.x_mm - current.baseline.expected_mm) > report.tolerance_mm,
    );
  for (const p of selected) {
    const label = mode === "compare" ? t("now") : pageName(p.page);
    sheet(p, mode === "compare" ? label + " · " + pageName(p.page) : label, shifted.has(p.page));
    measure(label, p, shifted.has(p.page));
  }
  $("measures").hidden = !$("measures").childElementCount;
  for (const id of ["one", "two", "compare"]) press(id, mode === id);
  press("guides", guides);
  press("theme", document.documentElement.classList.contains("dark"));
  press("focus", body.classList.contains("focus"));
  press("rail", !body.classList.contains("hide-rail"));
  press("panel", !body.classList.contains("hide-panel"));
  $("fit").textContent = zoom === 1 ? t("fit") : Math.round(zoom * 100) + "%";
  $("less").disabled = zoom <= 0.5;
  $("more").disabled = zoom >= 3;
  layout();
}
function setMode(id) {
  mode = id;
  zoom = 1;
  show(cur);
}
function move(direction) {
  show(mode === "two" ? cur - (cur % 2) + direction * 2 : cur + direction);
}
function changeZoom(delta) {
  zoom = Math.max(0.5, Math.min(3, Math.round((zoom + delta) * 100) / 100));
  show(cur);
}
function collapse() {
  body.classList.toggle("hide-rail", compact.matches);
  body.classList.toggle("hide-panel", compact.matches);
}
function toggle(id) {
  body.classList.remove("focus");
  body.classList.toggle("hide-" + id);
  if (compact.matches) body.classList.add(id === "panel" ? "hide-rail" : "hide-panel");
  show(cur);
}
$("prev").onclick = () => move(-1);
$("next").onclick = () => move(1);
$("jump").onchange = (e) => show((parseInt(e.target.value) || 1) - 1);
$("jump").onkeydown = (e) => {
  if (e.key === "Enter") e.target.blur();
};
$("filter").onchange = () => {
  renderIssues();
  show(cur);
};
$("guides").onclick = () => {
  guides = !guides;
  show(cur);
};
$("lang").onclick = () => {
  zh = !zh;
  translate();
  show(cur);
};
$("theme").onclick = () => {
  document.documentElement.classList.toggle("dark");
  show(cur);
};
$("focus").onclick = () => {
  body.classList.toggle("focus");
  show(cur);
};
$("rail").onclick = () => toggle("rail");
$("panel").onclick = $("close").onclick = () => toggle("panel");
$("less").onclick = () => changeZoom(-0.25);
$("more").onclick = () => changeZoom(0.25);
$("fit").onclick = () => {
  zoom = 1;
  show(cur);
};
for (const id of ["one", "two", "compare"]) $(id).onclick = () => setMode(id);
$("json").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, (key, v) => (key === "thumbnail" ? undefined : v), 2)], {
      type: "application/json",
    }),
  );
  a.download = "review.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
document.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.target.matches("input,select,textarea")) return;
  const actions = {
    ArrowLeft: "prev",
    ArrowRight: "next",
    f: "focus",
    g: "guides",
    "-": "less",
    "+": "more",
    0: "fit",
  };
  if (actions[e.key]) {
    e.preventDefault();
    $(actions[e.key]).click();
  }
  if (e.key === "Escape") {
    body.classList.remove("focus");
    collapse();
    show(cur);
  }
  if (e.key === "Home" || e.key === "End") {
    e.preventDefault();
    show(e.key === "Home" ? 0 : n - 1);
  }
});
new ResizeObserver(layout).observe($("canvas"));
compact.onchange = () => {
  collapse();
  show(cur);
};
mobile.onchange = () => {
  if (mode !== "compare") setMode(mobile.matches ? "one" : "two");
};
init();
collapse();
translate();
show(0);
