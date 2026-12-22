import { $, api, button, el, empty, icon, perform, select, time } from "./common.js";

const editor = $("#editor");
const modes = { observe_only: "仅观察", draft_approval: "草稿审批", autonomous: "自主执行" };
const levels = { normal: "普通", vip: "重要", restricted: "受限" };
const scopes = { app: "应用", contact: "联系人", global: "全局" };
const types = {
  contacts: {
    label: "联系人", keys: ["platform", "handle"],
    title: item => item.display_name || item.handle,
    note: item => item.platform + " · " + item.handle,
    tag: item => levels[item.trust_level],
    hint: "添加联系人，记录沟通偏好和关系备注。",
  },
  policies: {
    label: "策略", keys: ["scope_type", "scope_key"],
    title: item => item.scope_type === "global" ? "全局默认策略" : item.scope_key,
    note: item => scopes[item.scope_type] + " · 回复延迟 " + item.min_reply_delay_s + "–" + item.max_reply_delay_s + " 秒",
    tag: item => modes[item.mode],
    hint: "联系人策略优先，其次为应用和全局策略。",
  },
  landmarks: {
    label: "页面定位", keys: ["package_name", "name"],
    title: item => item.name, note: item => item.package_name, tag: () => "",
    hint: "记录常用页面的深层链接和进入方法。",
  },
};
let store = "contacts";
let sequence = 0;

function renderPolicyLink(rows) {
  const global = rows.find(item => item.scope_type === "global");
  $("#policy-link b").textContent = modes[global.mode];
  $("#policy-link").hidden = false;
}

export async function initPolicyLink() {
  renderPolicyLink(await api("policies"));
}

function recordButton(item) {
  const spec = types[store];
  const row = button("", null, "record");
  const text = el("div");
  text.append(el("strong", "", spec.title(item)), el("small", "", spec.note(item)));
  row.append(text);
  const tag = spec.tag(item);
  if (tag) row.append(el("span", "tag", tag));
  row.append(icon("back"));
  row.title = spec.title(item) + " · " + time(item.updated_at);
  row.onclick = () => edit(item);
  return row;
}

export async function listMemory(next = store) {
  const version = ++sequence;
  store = next;
  select("#records", "store", store);
  editor.replaceChildren(el("p", "loading", "正在读取记录…"));
  const rows = await api(store);
  if (version !== sequence) return;
  const spec = types[store];
  const title = el("div", "record-head");
  const create = button("新增" + spec.label, "plus");
  create.onclick = () => edit();
  title.append(el("span", "", spec.label + " · " + rows.length), create);
  editor.replaceChildren(title);
  if (store === "policies") {
    renderPolicyLink(rows);
    editor.append(el("p", "hint", spec.hint));
  }
  if (!rows.length) editor.append(empty("memory", "暂无" + spec.label, spec.hint));
  else editor.append(...rows.map(recordButton));
  editor.scrollTop = 0;
}

function edit(item) {
  const spec = types[store];
  const form = el("form", "memory-form");
  const back = button((item ? "编辑" : "新增") + spec.label, "back", "go-back");
  back.onclick = () => perform(() => listMemory());
  form.append(back);

  function field(key, title, { required, options, hint, type = "text", initial = "", parent = form } = {}) {
    const label = el("label", "", title);
    const input = el(options ? "select" : type === "textarea" ? "textarea" : "input");
    if (options) {
      for (const [value, text] of Object.entries(options)) input.add(new Option(text, value));
    } else if (type === "textarea") {
      input.rows = 3;
    } else {
      input.type = type;
      if (type === "number") { input.min = "0"; input.step = "any"; }
    }
    input.name = key;
    input.value = item ? item[key] : initial;
    if (hint) input.placeholder = hint;
    input.required = !!required;
    if (item && spec.keys.includes(key)) {
      if (options) {
        for (const option of input.options) option.disabled = !option.selected;
      } else input.readOnly = true;
    }
    label.append(input);
    parent.append(label);
    return input;
  }

  if (store === "contacts") {
    field("platform", "应用包名", { required: true, hint: "com.tencent.mm" });
    field("handle", "联系人标识", { required: true, hint: "会话标题或账号 ID" });
    field("display_name", "显示名称");
    field("trust_level", "信任等级", { options: levels, initial: "normal" });
    field("style_hint", "沟通风格", { hint: "例如，正式简洁" });
    field("notes", "备注", { type: "textarea" });
  } else if (store === "landmarks") {
    field("package_name", "应用包名", { required: true, hint: "com.tencent.mm" });
    field("name", "页面名称", { required: true });
    field("deep_link", "深层链接", { hint: "应用内链接" });
    field("hint", "导航提示", { type: "textarea", hint: "如何进入这个页面？" });
  } else {
    const scope = field("scope_type", "适用范围", { options: scopes, initial: "app" });
    const key = field("scope_key", "适用对象", { required: true });
    const syncKey = () => {
      key.readOnly = !!item || scope.value === "global";
      key.placeholder = scope.value === "contact" ? "应用包名:联系人标识" : "应用包名";
      if (!item) key.value = scope.value === "global" ? "*" : "";
    };
    scope.onchange = syncKey;
    syncKey();
    field("mode", "处理模式", { options: modes, initial: "draft_approval" });
    const delays = el("div", "delays");
    form.append(delays);
    const config = { parent: delays, type: "number", required: true };
    const low = field("min_reply_delay_s", "最短延迟（秒）", { ...config, initial: 3 });
    const high = field("max_reply_delay_s", "最长延迟（秒）", { ...config, initial: 8 });
    low.oninput = () => { high.min = low.value; };
    high.min = low.value;
    field("instructions", "自定义指令", { type: "textarea" });
  }

  const footer = el("div", "form-actions");
  if (item && item.scope_type !== "global") {
    const remove = button("删除", null, "remove");
    remove.onclick = () => {
      if (!window.confirm("确认删除" + spec.label + "「" + spec.title(item) + "」？此操作无法撤销。")) return;
      const params = new URLSearchParams(spec.keys.map(key => [key, item[key]]));
      perform(async () => {
        await api(store + "?" + params, "DELETE");
        await listMemory();
      }, form);
    };
    footer.append(remove);
  }
  const save = button("保存" + spec.label, "check", "primary");
  save.type = "submit";
  footer.append(save);
  form.append(footer);
  form.onsubmit = event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    for (const input of form.querySelectorAll('input[type="number"]')) values[input.name] = input.valueAsNumber;
    perform(async () => {
      await api(store, "PUT", values);
      await listMemory();
    }, form);
  };
  editor.replaceChildren(form);
  editor.scrollTop = 0;
}

for (const tab of document.querySelectorAll("[data-store]")) {
  tab.onclick = () => perform(() => listMemory(tab.dataset.store));
}
