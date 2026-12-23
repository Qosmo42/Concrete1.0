import { pipeline } from "@huggingface/transformers";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CodeAtlas } from "../dist/index.js";
const root = process.argv[2];
if (!root) throw Error("Provide the Infra/ui root");
const tasks = JSON.parse(
  fs.readFileSync(new URL("./tasks.json", import.meta.url), "utf8"),
).infra;
const cases = [
  [
    "delete.*archiv",
    "Which HTTP method removes archived alerts? A POST, B DELETE, C PUT",
    "B",
  ],
  [
    "valid.*email",
    "Minimum number of letters in the final domain suffix? A 2, B 3, C 4",
    "A",
  ],
  ["debounce", "What is the default delay in ms? A 100, B 200, C 300", "C"],
  [
    "file.*size",
    "When si is false which threshold is used? A 1000, B 1024, C 512",
    "B",
  ],
  [
    "wschannel",
    "What event sets the subscription flag true? A subscribed, B connected, C publication",
    "A",
  ],
  ["paginated", "What is the default initialLimit? A 20, B 50, C 10", "C"],
  [
    "scroll.*top",
    "Which effect dependency triggers scrolling? A hash, B pathname, C search",
    "B",
  ],
  [
    "half.*hour",
    "Which minute values leave the date unchanged? A 0 and 30, B 15 and 45, C only 0",
    "A",
  ],
];
const model = await pipeline(
  "text-generation",
  path.resolve(".codeatlas/models/benchmark"),
  {
    local_files_only: true,
    dtype: "q8",
    session_options: { intraOpNumThreads: 4 },
  },
);
async function ask(prompt, choices = ["A", "B", "C"]) {
  const text =
    model.tokenizer.apply_chat_template([{ role: "user", content: prompt }], {
      tokenize: false,
      add_generation_prompt: true,
    }) + "Answer:";
  const inputs = model.tokenizer(text, { add_special_tokens: false });
  const { logits } = await model.model(inputs);
  const vocab = logits.dims.at(-1);
  const scores = logits.data.subarray(-vocab);
  const score = (c) =>
    Math.max(
      ...[c, " " + c]
        .map((s) => model.tokenizer.encode(s, { add_special_tokens: false }))
        .filter((ids) => ids.length === 1)
        .map((ids) => scores[ids[0]]),
    );
  const answer = choices.sort((a, b) => score(b) - score(a))[0];
  return { input: inputs.input_ids.dims[1], output: 1, answer };
}
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-ab-"));
try {
  const atlas = CodeAtlas.open({ root, cacheDir });
  const totals = {};
  for (const [i, [query, target, ...markers]] of tasks.entries()) {
    const [pattern, question, expected] = cases[i];
    const prompt = query + "\n" + question;
    const files = execFileSync(
      "rg",
      ["-il", pattern, "src", "-g", "*.ts", "-g", "*.tsx"],
      { cwd: root, encoding: "utf8" },
    )
      .trim()
      .split("\n")
      .sort();
    const pick = await ask(
      "Choose the file implementing this task. Reply with its number only.\n" +
        prompt +
        "\n" +
        files.map((f, j) => j + 1 + " " + f).join("\n"),
      files.map((_, j) => String(j + 1)),
    );
    const selected = files[Number(pick.answer.match(/\d+/)?.[0]) - 1];
    const read = (f) =>
      f ? "// " + f + ":1\n" + fs.readFileSync(path.join(root, f), "utf8") : "";
    const contexts = { rg: read(selected), oracle: read(target) };
    if (process.argv[3] !== "baseline") {
      contexts.fixed = await atlas.getSemanticContext({
        query,
        mode: "hybrid",
        depth: 2,
        maxTokens: 2000,
        adaptive: false,
      });
      console.log(JSON.stringify({ query, embedding: atlas.embeddingStats }));
      contexts.atlas = await atlas.getSemanticContext({
        query,
        mode: "hybrid",
        depth: 2,
        maxTokens: 2000,
      });
    }
    const results = new Map();
    for (const [arm, raw] of Object.entries(contexts)) {
      const ids = model.tokenizer.encode(raw, { add_special_tokens: false });
      const context =
        ids.length <= 1200 ? raw : model.tokenizer.decode(ids.slice(0, 1200));
      if (!results.has(context))
        results.set(
          context,
          await ask(
            context +
              "\nRead the code above and answer with only the letter A, B or C.\n" +
              prompt,
          ),
        );
      const result = results.get(context);
      const found =
        context.includes("// " + target + ":") &&
        markers.every((m) => context.includes(m));
      const correct = result.answer.match(/[ABC]/)?.[0] === expected;
      const t = (totals[arm] ??= {
        input: 0,
        output: 0,
        found: 0,
        correct: 0,
        grounded: 0,
      });
      t.input += result.input + (arm === "rg" ? pick.input : 0);
      t.output += result.output + (arm === "rg" ? pick.output : 0);
      t.found += Number(found);
      t.correct += Number(correct);
      t.grounded += Number(found && correct);
      console.log(
        JSON.stringify({
          query,
          arm,
          found,
          correct,
          ...result,
          ...(arm === "rg" ? { pick } : {}),
        }),
      );
    }
  }
  console.log(JSON.stringify(totals));
} finally {
  fs.rmSync(cacheDir, { recursive: true, force: true });
  await model.dispose();
}
