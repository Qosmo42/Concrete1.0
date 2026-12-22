import { el, icon } from "./common.js";

export function thought(text, folded, live = false) {
  const details = el("details", live ? "thinking live" : "thinking");
  details.open = !folded;
  const label = el("summary");
  label.append(icon("trace"), live ? "正在思考" : "思考过程", icon("down"));
  details.append(label, el("pre", "", text));
  return details;
}

export function toolCard(call, output) {
  const card = el("details", "tool");
  const header = el("summary");
  const result = output.result;
  const safety = result?.status === "awaiting_human";
  if (safety) card.classList.add("safety");
  header.append(icon(safety ? "shield" : "terminal"), el("code", "", call.name));
  if (result?.status) header.append(el("span", "tool-state", result.status));
  header.append(icon("down"));
  const fields = el("div", "fields");
  fields.append(el("span", "", "参数"), el("pre", "", call.arguments),
    el("span", "", "结果"), el("pre", "", JSON.stringify(result, null, 2)));
  card.append(header, fields);
  return card;
}
