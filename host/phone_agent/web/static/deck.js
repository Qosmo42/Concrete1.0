import { $, api, button, el, empty, icon, perform, select, time } from "./common.js";
import { initPolicyLink, listMemory } from "./memory.js";

const approvals = new Map();
const batches = [];
let status;
let feed = "batches";

export function showTab(name) {
  select("#tabs", "tab", name);
  for (const panel of document.querySelectorAll(".view")) panel.hidden = panel.id !== name;
  if (name === "notifications") perform(() => loadFeed(feed));
}

for (const tab of document.querySelectorAll("[data-tab]")) {
  tab.onclick = () => {
    showTab(tab.dataset.tab);
    if (tab.dataset.tab === "memory") perform(() => listMemory());
  };
}
$("#policy-link").onclick = () => {
  showTab("memory");
  perform(() => listMemory("policies"));
};

function count(number) {
  $("#pending").textContent = number;
  $("#pending").classList.toggle("has-items", number > 0);
}

function canExecute() {
  return status?.connected && !status.takeover_active;
}

export function setDeckStatus(data) {
  status = data;
  count(status.pending_approvals);
  for (const approve of document.querySelectorAll(".approve")) approve.disabled = !canExecute();
  if (feed === "batches" && !batches.length) showBatches();
}

function removeApproval(id) {
  approvals.get(id)?.remove();
  approvals.delete(id);
  $("#empty-inbox").hidden = approvals.size > 0;
  count(approvals.size);
}

function addApproval(item) {
  if (item.status !== "pending" || approvals.has(item.id)) return;
  const proposal = JSON.parse(item.proposed_action_json);
  const safety = item.kind === "safety_gate";
  const canApprove = !safety && !!proposal.tool;
  const card = el("article", "approval" + (safety ? " blocked" : ""));
  const meta = el("div", "card-meta");
  const labels = { draft_reply: "回复草稿", safety_gate: "安全拦截", external_action: "外部操作" };
  meta.append(icon(safety ? "shield" : "inbox"), labels[item.kind], el("time", "", time(item.created_at)));
  card.append(meta, el("h3", "", item.title));
  const target = [item.platform, item.conversation_key].filter(Boolean).join(" · ");
  if (target) card.append(el("small", "", target));
  card.append(el("p", "", item.reason));
  if (proposal.tool) {
    const details = el("details", "proposal");
    const title = el("summary");
    title.append(icon("terminal"), proposal.tool, icon("down"));
    details.append(title, el("pre", "", JSON.stringify(proposal.args, null, 2)));
    card.append(details);
  }
  const draft = proposal.args?.text ?? proposal.draft_text ?? proposal.request?.proposed_text;
  const input = el("textarea");
  if (draft != null) {
    input.setAttribute("aria-label", "编辑回复草稿");
    input.value = draft;
    input.rows = 4;
    input.readOnly = !canApprove;
    card.append(input);
  }
  const footer = el("div", "form-actions");
  const base = "approvals/" + encodeURIComponent(item.id);
  const reject = button("Reject", "close", "reject");
  reject.onclick = () => perform(async () => {
    await api(base + "/reject", "POST");
    removeApproval(item.id);
  }, card);
  footer.append(reject);
  if (canApprove) {
    const approve = button("Approve & Execute", "check", "primary approve");
    approve.disabled = !canExecute();
    approve.onclick = () => perform(async () => {
      const body = draft != null && draft !== input.value ? { edited_text: input.value } : {};
      await api(base + "/approve", "POST", body);
      removeApproval(item.id);
    }, card);
    footer.append(approve);
  } else {
    card.append(el("p", "attention", "请直接在设备上处理，系统不会代为执行。"));
  }
  card.append(footer);
  approvals.set(item.id, card);
  $("#empty-inbox").hidden = true;
  $("#approvals").prepend(card);
  count(approvals.size);
}

function notice(title, packageName, messages) {
  const card = el("article", "notice");
  const header = el("div", "card-meta");
  header.append(el("span", "", packageName), el("time", "", time(messages.at(-1).post_time_ms)));
  card.append(header, el("h3", "", title));
  for (const message of messages) {
    card.append(el("p", "", message.big_text || message.text || message.sub_text));
  }
  return card;
}

function showBatches() {
  const list = $("#feed");
  if (!batches.length) {
    const enabled = status?.watch_enabled;
    list.replaceChildren(empty("watch", enabled ? "等待新通知" : "通知监听已关闭",
      enabled ? "同一会话的连续消息会合并显示。" : "开启顶部的 Watch 后，可在这里查看合并消息。"));
    return;
  }
  list.replaceChildren(...batches.map(batch => notice(batch.conversation_key, batch.package_name, batch.events)));
}

async function loadFeed(name) {
  feed = name;
  select("#feeds", "feed", name);
  const list = $("#feed");
  if (feed === "batches") {
    showBatches();
    return;
  }
  if (!status?.ping?.notif_connected) {
    list.replaceChildren(empty("watch", "通知服务未连接", "连接设备并为 Portal 开启通知访问权限。"));
    return;
  }
  list.replaceChildren(el("p", "loading", "正在读取通知…"));
  const data = await api("notifications");
  if (feed !== name) return;
  const rows = data[name].sort((a, b) => b.post_time_ms - a.post_time_ms);
  if (rows.length) list.replaceChildren(...rows.map(row =>
    notice(row.conversation_title || row.title, row.package_name, [row])));
  else list.replaceChildren(empty("watch", "暂无通知", "设备收到通知后会在这里显示。"));
}

for (const tab of document.querySelectorAll("[data-feed]")) {
  tab.onclick = () => perform(() => loadFeed(tab.dataset.feed));
}

export async function deckEvent(type, data) {
  if (type === "approval.created") addApproval(data);
  if (type === "approval.resolved") removeApproval(data.id);
  if (type === "notification.batch") {
    batches.unshift(data);
    if (batches.length > 50) batches.pop();
    if (feed === "batches") showBatches();
    else if (!$("#notifications").hidden) await loadFeed(feed);
  }
}

async function initInbox() {
  const rows = await api("approvals");
  rows.sort((a, b) => a.created_at - b.created_at).forEach(addApproval);
}

export async function initDeck() {
  await Promise.all([initInbox(), initPolicyLink()]);
}
