import path from "node:path";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

type Doc = {
  file: string;
  symbols: {
    name: string;
    line: number;
    end: number;
    keywords: string[];
    comments: string[];
  }[];
};
export type VectorMode = "semantic" | "hybrid";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
async function loadModel(dir: string) {
  const { pipeline } = await import("@huggingface/transformers");
  return pipeline("feature-extraction", dir, {
    local_files_only: true,
    dtype: "q8",
    session_options: { intraOpNumThreads: 4 },
  });
}
let current: { key: string; model: ReturnType<typeof loadModel> } | undefined;
function getModel(dir: string) {
  if (!fs.existsSync(path.join(dir, "onnx/model_quantized.onnx")))
    throw Error(
      "Local E5 model missing. Run codeatlas models or set CODEATLAS_MODEL.",
    );
  const key = hash(
    JSON.stringify([
      dir,
      ...[
        "config.json",
        "tokenizer.json",
        "tokenizer_config.json",
        "onnx/model_quantized.onnx",
      ].map((f) => {
        const st = fs.statSync(path.join(dir, f));
        return [st.mtimeMs, st.size];
      }),
    ]),
  );
  if (current?.key !== key) current = { key, model: loadModel(dir) };
  return current;
}
export async function rank(
  entries: Doc[],
  query: string,
  cacheDir: string,
  stats: {
    queryTokens: number;
    passageTokens: number;
    embedded: number;
    cached: number;
  },
) {
  if (!query.trim()) throw Error("Empty query");
  if (!entries.length) return [];
  const dir = path.resolve(
    process.env.CODEATLAS_MODEL ?? ".codeatlas/models/embedding",
  );
  const { key, model } = getModel(dir);
  const encoder = await model;
  async function embed(texts: string[]) {
    for (const text of texts) {
      const count = encoder.tokenizer.encode(text).length;
      if (text.startsWith("query: ")) stats.queryTokens += count;
      else stats.passageTokens += count;
    }
    const out = await encoder(texts, { pooling: "mean", normalize: true });
    const size = out.dims[1];
    return texts.map((_, i) =>
      Float32Array.from(
        out.data.slice(i * size, (i + 1) * size) as Float32Array,
      ),
    );
  }
  const [q] = await embed(["query: " + query.slice(0, 512)]);
  const docs = entries.flatMap((e) =>
    e.symbols.map((s) => {
      const title = s.name.replace(/([a-z])([A-Z])/g, "$1 $2");
      const text =
        "passage: " +
        [
          title,
          e.file.replace(/[-_/]/g, " "),
          ...s.comments.slice(0, 8),
          ...s.keywords.slice(0, 20),
        ]
          .join(" ")
          .slice(0, 400);
      return { file: e.file, s, text, key: hash(key + text) };
    }),
  );
  const db = new DatabaseSync(path.join(cacheDir, "vectors.db"));
  const vectors = new Map<string, Float32Array>();
  try {
    db.exec(
      "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS embeddings(id TEXT PRIMARY KEY, vec BLOB NOT NULL)",
    );
    const read = db.prepare("SELECT vec FROM embeddings WHERE id=?");
    const save = db.prepare("INSERT OR REPLACE INTO embeddings VALUES (?,?)");
    const missing = new Map<string, string>();
    for (const d of docs) {
      const bytes = read.get(d.key)?.vec;
      if (bytes instanceof Uint8Array && bytes.length === q.byteLength)
        vectors.set(d.key, new Float32Array(Uint8Array.from(bytes).buffer));
      else missing.set(d.key, d.text);
    }
    const todo = [...missing];
    stats.embedded = todo.length;
    stats.cached = vectors.size;
    for (let i = 0; i < todo.length; i += 16) {
      const batch = todo.slice(i, i + 16);
      const values = await embed(batch.map(([, text]) => text));
      db.exec("BEGIN IMMEDIATE");
      batch.forEach(([k], j) => {
        vectors.set(k, values[j]);
        save.run(k, Buffer.from(values[j].buffer));
      });
      db.exec("COMMIT");
    }
  } finally {
    db.close();
  }
  const grouped = new Map<
    string,
    { name: string; line: number; end: number; score: number }[]
  >();
  for (const { file, s, key } of docs) {
    const v = vectors.get(key)!;
    const cosine = q.reduce((sum, n, i) => sum + n * v[i], 0);
    const score = cosine;
    const hits = grouped.get(file) ?? [];
    hits.push({ name: s.name, line: s.line, end: s.end, score });
    grouped.set(file, hits);
  }
  return [...grouped]
    .map(([file, hits]) => {
      hits.sort((a, b) => b.score - a.score);
      return { file, hits, score: hits[0].score };
    })
    .sort((a, b) => b.score - a.score);
}

export async function downloadModel() {
  const { execFileSync } = await import("node:child_process");
  const dir = path.resolve(
    process.env.CODEATLAS_MODEL ?? ".codeatlas/models/embedding",
  );
  fs.mkdirSync(path.join(dir, "onnx"), { recursive: true });
  for (const file of [
    "config.json",
    "tokenizer.json",
    "tokenizer_config.json",
    "onnx/model_quantized.onnx",
  ]) {
    const dest = path.join(dir, file);
    if (fs.existsSync(dest)) continue;
    const tmp = dest + "." + process.pid + ".part";
    console.log("Downloading", file);
    try {
      execFileSync(
        "curl",
        [
          "-fsSL",
          "--retry",
          "3",
          "-o",
          tmp,
          "https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/" +
            file,
        ],
        { stdio: "inherit" },
      );
      fs.renameSync(tmp, dest);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  console.log("E5 model ready at", dir);
}
