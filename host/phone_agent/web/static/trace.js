import { $, api, el, icon, perform, time } from "./common.js";
import { thought, toolCard } from "./steps.js";

const states = {
  queued: "排队中", running: "执行中", paused: "已暂停", awaiting_human: "等待人工处理",
  completed: "已完成", failed: "执行失败", cancelled: "已取消",
};
const active = run => ["queued", "running", "paused"].includes(run.status);
const stream = $("#stream");
const history = $("#history");
const runs = new Map();
let current;
let status;
let folded = false;
let pinned = true;
let partial;
let loadedSteps = 0;
let reading;

function scroll() {
  if (pinned) stream.scrollTop = stream.scrollHeight;
  $("#latest").hidden = pinned;
}
stream.onscroll = () => {
  pinned = stream.scrollHeight - stream.clientHeight - stream.scrollTop < 40;
  $("#latest").hidden = pinned;
};
$("#latest").onclick = () => { pinned = true; scroll(); };

function renderControls() {
  const run = runs.get(current);
  $("#cancel").hidden = !run || !active(run);
  $("#fold").disabled = !history.querySelector(".thinking");
  const select = $("#runs");
  select.disabled = runs.size === 0;
  if (runs.size) {
    const sorted = [...runs.values()].sort((a, b) => b.started_at - a.started_at);
    select.replaceChildren(...sorted.map(item => new Option(states[item.status] + " · " + item.goal, item.id)));
    select.value = current;
    select.title = run.goal;
  }
  if (!status) return;
  const blocked = status.takeover_active ? "手动接管中" : !status.connected ? "设备离线" :
    !status.ping.a11y_connected ? "请开启无障碍服务" : !status.model_ready ? "未配置模型密钥" : "";
  $("#run").disabled = !!blocked || !$("#goal").value.trim();
  const hint = $("#readiness");
  hint.replaceChildren();
  if (status.takeover_active) hint.append(icon("stop"), "手动接管中");
  else if (!status.model_ready) hint.append(icon("key"), "未配置 DEEPSEEK_API_KEY");
  else if (blocked) hint.append(icon("phone"), blocked);
  else hint.append(el("kbd", "", "Ctrl"), "+", el("kbd", "", "Enter"), "执行任务");
  hint.title = blocked;
  hint.classList.toggle("blocked", status.takeover_active);
}

export function setMissionStatus(value) {
  status = value;
  renderControls();
}

function heading() {
  const run = runs.get(current);
  const badge = el("span", "state", states[run.status]);
  badge.dataset.status = run.status;
  const meta = el("div", "trace-meta");
  meta.append(badge, time(run.started_at), el("code", "", run.id));
  const banner = el("div", "run-summary");
  banner.append(meta, el("h2", "", run.goal));
  history.firstElementChild?.remove();
  history.prepend(banner);
}

function appendStep(step) {
  if (step.step_no <= loadedSteps) return;
  loadedSteps = step.step_no;
  const block = el("article", "step");
  const meta = el("div", "trace-meta");
  meta.append(el("b", "", "STEP " + String(step.step_no).padStart(2, "0")), time(step.created_at),
    el("code", "", step.tree_hash));
  block.append(meta);
  if (step.reasoning) {
    const details = thought(step.reasoning, folded);
    if (partial) details.open = partial.open;
    block.append(details);
  }
  partial?.remove();
  partial = null;
  const results = JSON.parse(step.tool_results_json);
  for (const call of JSON.parse(step.tool_calls_json)) {
    const output = results.find(entry => entry.tool_call_id === call.id);
    block.append(toolCard(call, output));
    const settle = output.result?.settle;
    if (settle) {
      const line = el("div", "settle");
      line.classList.toggle("unsettled", !settle.settled);
      line.append(icon(settle.settled ? "check" : "clock"), settle.settled ? "已稳定" : "等待超时",
        settle.elapsed_ms + " ms · " + settle.event_count + " events");
      block.append(line);
    }
  }
  history.append(block);
}

function summary() {
  const run = runs.get(current);
  if (run.final_summary) {
    const result = el("article", "final " + run.status);
    result.append(el("h3", "", states[run.status]), el("p", "", run.final_summary));
    history.append(result);
  }
}

function start(id) {
  current = id;
  loadedSteps = 0;
  partial = null;
  pinned = true;
  history.replaceChildren();
  $("#empty-trace").hidden = true;
  history.hidden = false;
  heading();
  renderControls();
}

async function load(id) {
  start(id);
  const queued = [];
  reading = queued;
  const loading = el("p", "loading", "正在读取任务记录…");
  history.append(loading);
  try {
    const { run, steps } = await api("runs/" + encodeURIComponent(id));
    if (current !== id || reading !== queued) return;
    runs.set(run.id, run);
    heading();
    steps.forEach(appendStep);
    summary();
  } finally {
    loading.remove();
    if (reading === queued) {
      reading = null;
      for (const [type, data] of queued) runEvent(type, data);
      renderControls();
      scroll();
    }
  }
}

export async function initRuns() {
  const recent = await api("runs");
  for (const run of recent) if (!runs.has(run.id)) runs.set(run.id, run);
  if (current) renderControls();
  else if (recent.length) await load((recent.find(active) || recent[0]).id);
}

export function runEvent(type, data) {
  if (type === "run.started") {
    runs.set(data.id, data);
    if (current === data.id) {
      heading();
      renderControls();
      return;
    }
    reading = null;
    start(data.id);
    scroll();
    return;
  }
  const id = type === "run.finished" ? data.id : data.run_id;
  if (reading && id === current) {
    reading.push([type, data]);
    return;
  }
  if (type === "run.finished") {
    runs.set(id, data);
    if (!current) start(id);
    if (id === current) {
      heading();
      if (partial) {
        partial.classList.remove("live");
        partial.querySelector("summary").replaceChildren(icon("trace"), "思考过程", icon("down"));
        partial = null;
      }
      history.querySelector(".final")?.remove();
      summary();
    }
    renderControls();
  } else if (id === current && type === "run.step") {
    appendStep(data);
    renderControls();
  } else if (id === current && type === "run.reasoning_delta") {
    if (!partial) {
      partial = thought("", folded, true);
      history.append(partial);
      $("#fold").disabled = false;
    }
    partial.querySelector("pre").append(data.text);
  }
  scroll();
}

$("#runs").onchange = event => perform(() => load(event.target.value));
$("#fold").onclick = () => {
  folded = !folded;
  const label = folded ? "展开思考过程" : "收起思考过程";
  $("#fold").title = label;
  $("#fold").setAttribute("aria-label", label);
  $("#fold").replaceChildren(icon(folded ? "open" : "fold"));
  for (const item of history.querySelectorAll(".thinking")) item.open = !folded;
  scroll();
};
$("#goal").oninput = renderControls;
$("#goal").onkeydown = event => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
    event.preventDefault();
    $("#composer").requestSubmit();
  }
};
for (const suggestion of document.querySelectorAll("[data-goal]")) {
  suggestion.onclick = () => {
    $("#goal").value = suggestion.dataset.goal;
    $("#goal").focus();
    renderControls();
  };
}
$("#composer").onsubmit = event => {
  event.preventDefault();
  if ($("#run").disabled) return;
  perform(async () => {
    const run = await api("runs", "POST", { goal: $("#goal").value.trim(), source: "web" });
    if (!runs.has(run.id)) runEvent("run.started", run);
    $("#goal").value = "";
    renderControls();
  }, $("#composer"));
};
$("#cancel").onclick = () => perform(() => api("runs/" + encodeURIComponent(current) + "/cancel", "POST"), $("#cancel"));
