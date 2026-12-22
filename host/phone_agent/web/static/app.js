import { $, api, perform, select, showError } from "./common.js";
import { initRuns, runEvent, setMissionStatus } from "./trace.js";
import { initDeck, deckEvent, setDeckStatus, showTab } from "./deck.js";

const connection = $("#connection");
const screen = $("#screen");
const offline = $("#offline");
const hardware = document.querySelectorAll("[data-key]");
const leaseNames = { INTERACTIVE_MISSION: "MISSION", PROACTIVE_WATCH: "WATCH", HUMAN_TAKEOVER: "TAKEOVER" };
let status;
let viewport;
let mode = "som";
let initialViewRequested = false;
let previewId = 0;

function clearScreen(title, message) {
  previewId++;
  screen.querySelector("img")?.remove();
  offline.hidden = false;
  $("#offline strong").textContent = title;
  $("#offline p").textContent = message;
}

function metadata(view) {
  for (const [id, value] of [
    ["package", view?.package_name], ["activity", view?.activity_name],
    ["dimensions", view && view.screen.width + " × " + view.screen.height], ["count", view?.node_count],
  ]) {
    const label = $("#" + id);
    label.textContent = value === "" || value == null ? "—" : value;
    label.title = label.textContent;
  }
}

async function renderViewport(view) {
  viewport = view;
  initialViewRequested = true;
  metadata(view);
  if (view === null) {
    clearScreen("已隐藏受保护画面", "请在设备上完成操作后刷新");
    return;
  }
  $(".bezel").style.setProperty("--aspect", view.screen.width / view.screen.height);
  const encoded = mode === "som" ? view.som_base64 : view.raw_base64;
  if (!encoded) {
    clearScreen("暂无画面", "点击 Refresh 获取设备截图");
    return;
  }
  const id = ++previewId;
  const image = new Image();
  image.alt = mode === "som" ? "带编号的设备截图" : "设备原始截图";
  image.draggable = false;
  image.src = "data:image/jpeg;base64," + encoded;
  try {
    await image.decode();
  } catch (error) {
    if (id === previewId) clearScreen("画面无法解码", "请刷新手机画面");
    throw error;
  }
  if (id !== previewId) return;
  image.className = "ready";
  image.onclick = event => {
    if (id !== previewId) return;
    const bounds = image.getBoundingClientRect();
    const x = Math.floor((event.clientX - bounds.left) * view.screen.width / bounds.width);
    const y = Math.floor((event.clientY - bounds.top) * view.screen.height / bounds.height);
    if (x >= 0 && y >= 0 && x < view.screen.width && y < view.screen.height) {
      act({ action: "tap", x, y });
    }
  };
  offline.hidden = true;
  screen.querySelector("img")?.remove();
  screen.append(image);
}

function refresh() {
  perform(async () => {
    const requestedAt = previewId;
    try {
      const view = await api("observe", "POST", { include_screenshot: true, annotate_som: true });
      // A newer live frame or a safety clear supersedes this HTTP response.
      if (status.connected && requestedAt === previewId) await renderViewport(view);
    } catch (error) {
      if (requestedAt === previewId) {
        viewport = null;
        metadata(null);
        clearScreen("无法获取画面", "请检查设备后点击 Refresh");
      }
      throw error;
    }
  }, $("#refresh"));
}

function act(action) {
  perform(async () => {
    const result = await api("act", "POST", { ...action, source: "web" });
    if (result.status === "awaiting_human") {
      showTab("inbox");
      $('.mobile [data-section="operations"]').click();
    }
  }, $("#device"));
}

function renderStatus(data) {
  status = data;
  const { connected, ping, lease_priority, takeover_active } = status;
  connection.dataset.state = connected ? "online" : "offline";
  $("#connection span").textContent = connected ? "Online" : "Offline";
  connection.title = connected ? (status.device_serial || "Android") + " · API " + ping.sdk_int : "设备离线";
  const lease = takeover_active ? "TAKEOVER" : lease_priority ? leaseNames[lease_priority] : "IDLE";
  $("#lease").dataset.state = lease;
  $("#lease span").textContent = lease;
  $("#lease").title = status.lease_owner || "当前没有任务占用设备";
  $("#model span").textContent = status.model + " · " + status.reasoning_effort;
  $("#model").title = status.model_ready ? "模型已配置" : "未配置 DEEPSEEK_API_KEY";
  $("#watch").setAttribute("aria-checked", status.watch_enabled);
  $("#watch").disabled = !status.watch_enabled && (!connected || !ping.notif_connected || takeover_active);
  $("#watch").title = status.watch_enabled ? "关闭通知监听" : "开启通知监听";
  $("#emergency").disabled = false;
  $("#emergency").setAttribute("aria-pressed", takeover_active);
  $("#emergency span").textContent = takeover_active ? "Release Takeover" : "Emergency Stop";
  $("#emergency").title = takeover_active ? "解除手动接管，允许新任务运行" : "停止自动任务并接管设备";
  const ready = connected && ping.a11y_connected;
  $("#refresh").disabled = !ready;
  for (const button of hardware) button.disabled = !ready;
  if (!ready) {
    initialViewRequested = false;
    viewport = null;
    metadata(null);
    $(".bezel").style.removeProperty("--aspect");
    if (connected) clearScreen("无障碍服务未开启", "请在手机设置中启用 Portal");
    else clearScreen("设备未连接", "通过 USB 连接 Android 设备");
  } else if (!initialViewRequested && !lease_priority) {
    initialViewRequested = true;
    clearScreen("正在获取画面", "等待设备截图");
    refresh();
  }
  setMissionStatus(status);
  setDeckStatus(status);
}

$("#refresh").onclick = refresh;
for (const button of hardware) {
  button.onclick = () => act({ action: "global", global_action: button.dataset.key });
}
for (const button of document.querySelectorAll("[data-mode]")) {
  button.onclick = () => {
    mode = button.dataset.mode;
    select("#mode", "mode", mode);
    if (viewport) perform(() => renderViewport(viewport));
  };
}
$("#watch").onclick = event => perform(async () => {
  renderStatus(await api("watch/toggle", "POST", { enabled: !status.watch_enabled }));
}, event.currentTarget);
$("#emergency").onclick = event => perform(async () => {
  renderStatus(await api("emergency-stop", "POST", { active: !status.takeover_active }));
}, event.currentTarget);

for (const button of document.querySelectorAll(".mobile button")) {
  button.onclick = () => {
    $("main").dataset.section = button.dataset.section;
    select(".mobile", "section", button.dataset.section);
  };
}

const events = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws/events");
events.onmessage = event => perform(async () => {
  const { type, data } = JSON.parse(event.data);
  if (type === "status") renderStatus(data);
  else if (type === "viewport" && (!data || data.snapshot_id !== viewport?.snapshot_id)) await renderViewport(data);
  else if (type.startsWith("run.")) await runEvent(type, data);
  else await deckEvent(type, data);
});
events.onclose = () => {
  viewport = null;
  $("#device").inert = true;
  $("#composer").inert = true;
  $("#watch").disabled = true;
  connection.dataset.state = "error";
  $("#connection span").textContent = "Disconnected";
  clearScreen("服务连接中断", "请检查守护进程并刷新页面");
  showError(new Error("实时连接已断开，请检查本机守护进程并刷新页面。"));
};
perform(async () => {
  const initial = await api("status");
  if (!status) renderStatus(initial);
});
perform(initRuns);
perform(initDeck);
