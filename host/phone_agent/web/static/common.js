export const $ = selector => document.querySelector(selector);

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "/static/icons.svg#" + name);
  svg.append(use);
  return svg;
}

export function button(label, symbol, className) {
  const result = el("button", className, label);
  result.type = "button";
  if (symbol) result.prepend(icon(symbol));
  return result;
}

export function empty(symbol, title, hint) {
  const node = el("div", "empty");
  node.append(icon(symbol), el("h2", "", title), el("p", "", hint));
  return node;
}

export function select(group, key, selected) {
  for (const button of document.querySelectorAll(group + " button")) {
    const active = button.dataset[key] === selected;
    button.setAttribute("aria-pressed", String(active));
    button.classList.toggle("active", active);
  }
}

const formatTime = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export const time = ms => formatTime.format(ms);

export async function api(path, method = "GET", data) {
  const options = { method };
  if (data !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(data);
  }
  const response = await fetch("/api/" + path, options);
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok) {
    const reason = Array.isArray(result.detail)
      ? result.detail.map(issue => issue.loc.slice(1).join(".") + " " + issue.msg).join("\n")
      : result.detail;
    throw new Error(typeof reason === "string" ? reason : JSON.stringify(reason));
  }
  return result;
}

export function showError(error) {
  $("#alert span").textContent = error.message;
  $("#alert").hidden = false;
}

$("#dismiss").onclick = () => { $("#alert").hidden = true; };

// Block a second invocation only while this exact user action is in flight.
export async function perform(action, control) {
  if (control?.inert) return;
  if (control) {
    control.inert = true;
    control.setAttribute("aria-busy", "true");
  }
  try {
    await action();
  } catch (error) {
    showError(error);
  } finally {
    if (control) {
      control.inert = false;
      control.removeAttribute("aria-busy");
    }
  }
}
