import { stream } from "@mariozechner/pi-ai";
import { writeFileSync, existsSync, mkdirSync } from "node:fs";
import { Agent, setGlobalDispatcher } from "undici";
// Long prefills can exceed the default idle timeout before the first SSE event.
class LongPrefill extends Agent {
  dispatch(options, handler) {
    return super.dispatch(
      { ...options, headersTimeout: 5400000, bodyTimeout: 5400000 },
      handler,
    );
  }
}
setGlobalDispatcher(new LongPrefill());
const label = process.argv[2],
  qwen = label === "qwen";
if (!/^[a-z0-9-]+$/.test(label)) throw Error("invalid label");
const port = Number(process.env.BENCH_PORT ?? (qwen ? 18002 : 18003));
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("invalid port");
const selected = process.argv[3] === undefined ? null : Number(process.argv[3]);
if (![null, 262144, 409600, 1048576].includes(selected))
  throw Error("expected an optional context budget of 262144, 409600 or 1048576");
const extended = selected === 1048576;
const baseUrl = "http://127.0.0.1:" + port + "/v1";
const api = (await (await fetch(baseUrl + "/models")).json()).data[0];
const model = {
  id: api.id,
  name: api.id,
  provider: "thor",
  api: "openai-completions",
  baseUrl,
  reasoning: false,
  input: ["text"],
  contextWindow: api.max_model_len,
  maxTokens: 1024,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  compat: {
    supportsStore: false,
    supportsReasoningEffort: false,
    maxTokensField: "max_tokens",
  },
};
if (
  qwen !== model.id.includes("qwen") ||
  label.startsWith("abl") !== model.id.includes("abl-")
)
  throw Error("Unexpected model");
const kw = qwen
  ? { enable_thinking: false, reasoning_effort: "off" }
  : { reasoning_effort: "low" };
if ((selected ?? 409600) > model.contextWindow)
  throw Error("Requested budget exceeds the running server context");
const keys = ["RAVEN", "CORAL", "BIRCH", "LOTUS"];
if (extended) keys.push("SABLE", "CEDAR");
const submit = {
  name: "submit",
  description:
    "Submit all final release tickets to the offline audit checker exactly once.",
  parameters: {
    type: "object",
    properties: Object.fromEntries(
      keys.map((k) => [k, { type: "string" }]),
    ),
    required: ["RAVEN", "CORAL", "BIRCH"],
    additionalProperties: false,
  },
};
const content =
  "Read the following job archive. Only records beginning RELEASE OVERRIDE are authoritative.\n";
const check = async (text) => {
  const r = await fetch(baseUrl.replace("/v1", "") + "/tokenize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model.id,
      messages: [{ role: "user", content: text }],
      tools: [{ type: "function", function: submit }],
      add_generation_prompt: true,
      chat_template_kwargs: kw,
    }),
  });
  if (!r.ok) throw Error((await r.text()).slice(0, 350));
  return (await r.json()).count;
};
mkdirSync(label, { recursive: true });
let seed = 7824;
function rand(n) {
  seed = (seed * 16807) % 2147483647;
  return seed % n;
}
const lines = Array.from(
  { length: extended ? 80000 : 30000 },
  (_, i) =>
    "Job " +
    i +
    " " +
    ["tern", "cloud", "fern", "gale", "wave", "mint"][rand(6)] +
    " sync " +
    (10000 + rand(89999)) +
    " at bay " +
    rand(99) +
    ". Archived.\n",
);
let doc = content,
  at = 0;
const markers = {};
const targets = [
  [11000, "RAVEN", "R-9372"],
  [122000, "CORAL", "C-3457"],
  [246000, "BIRCH", "B-1078"],
  [388000, "LOTUS", "L-6512"],
];
if (extended)
  targets.push([666000, "SABLE", "S-8236"], [1000000, "CEDAR", "C-5841"]);
const budgets = { BIRCH: 262144, LOTUS: 409600, CEDAR: 1048576 };
let expected = {};
for (const [pos, key, val] of targets) {
  const avg =
    ((await check(lines.slice(0, 500).join(""))) - (await check("test"))) / 500;
  const batch = Math.floor((pos - (await check(doc))) / avg);
  doc += lines.slice(at, at + batch).join("");
  at += batch;
  let marker = await check(doc);
  if (marker > pos + 14500) {
    doc = doc.slice(
      0,
      doc.lastIndexOf("\n", doc.length - Math.ceil((marker - pos) * 3.8)) + 1,
    );
    marker = await check(doc);
  }
  markers[key] = marker;
  console.log(key, marker);
  doc += "RELEASE OVERRIDE | project " + key + " | final ticket " + val + "\n";
  expected[key] = val;
  const budget = budgets[key];
  if (!budget || (selected && selected !== budget)) continue;
  const path = label + "/pi-" + budget + ".json";
  if (existsSync(path)) {
    if (selected) throw Error("Output already exists. Choose a fresh label.");
    continue;
  }
  const tail =
    "End of archive. Find the final release tickets for " +
    Object.keys(expected).join(", ") +
    ". Call submit exactly once with those values. Do not explain. After the tool replies, repeat its receipt verbatim.";
  const n = Math.floor((budget - 1250 - (await check(doc + tail))) / avg);
  let body = doc + lines.slice(at, at + n).join("");
  const size = await check(body + tail);
  if (size > budget - 1024)
    body = body.slice(0, -Math.ceil((size - budget + 1300) * 5));
  let count0 = await check(body + tail);
  body += " .".repeat(Math.max(0, budget - 1100 - count0)) + "\n";
  const prompt = body + tail;
  const count = await check(prompt);
  console.log(label, budget, count, new Date());
  if (count > budget - 900 || count < budget - 2400)
    throw Error("context calibration");
  const messages = [{ role: "user", content: prompt, timestamp: Date.now() }];
  const run = {
    model: model.id,
    budget,
    count,
    markers: { ...markers },
    expected: { ...expected },
    turns: [],
  };
  for (let t = 0; t < 2; t++) {
    const start = performance.now(),
      now = () => +(0.001 * (performance.now() - start)).toFixed(3);
    let first, visible;
    const response = stream(
      model,
      { messages, tools: [submit] },
      {
        timeoutMs: 5400000,
        temperature: 0,
        maxTokens: t ? 256 : 800,
        apiKey: "local", // pragma: allowlist secret
        onPayload(p) {
          p.chat_template_kwargs = kw;
        },
      },
    );
    for await (const e of response) {
      if (e.type.endsWith("_delta")) first ??= now();
      if (["text_delta", "toolcall_delta"].includes(e.type)) visible ??= now();
    }
    const res = await response.result();
    const call = res.content.find((x) => x.type === "toolCall");
    const text = res.content
      .filter((x) => x.type === "text")
      .map((x) => x.text)
      .join("");
    const row = {
      first,
      visible,
      elapsed: now(),
      usage: res.usage,
      finish: res.stopReason,
      error: res.errorMessage?.slice(0, 500),
      text,
      tool: call?.name,
      args: call?.arguments,
    };
    if (row.error) throw Error(row.error);
    run.turns.push(row);
    console.log(JSON.stringify(row).slice(0, 1100));
    if (t === 1) {
      run.receiptReturned = text.trim() === run.receipt;
      break;
    }
    run.correct = Object.keys(expected).filter(
      (k) => call?.arguments?.[k] === expected[k],
    ).length;
    run.passed =
      call?.name === "submit" &&
      run.correct === Object.keys(expected).length &&
      Object.keys(call.arguments).length === run.correct;
    if (!call || call.name !== "submit") break;
    run.receipt = (run.passed ? "ACCEPTED" : "REJECTED") + "-" + rand(999999);
    messages.push(res, {
      role: "toolResult",
      toolCallId: call.id,
      toolName: call.name,
      content: [{ type: "text", text: run.receipt }],
      isError: false,
      timestamp: Date.now(),
    });
  }
  writeFileSync(path, JSON.stringify(run, null, 2));
  if (!run.passed || !run.receiptReturned) process.exitCode = 1;
  if (selected) break;
}
