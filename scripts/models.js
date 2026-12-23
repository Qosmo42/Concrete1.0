import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const models = {
  benchmark: [
    "onnx-community/Qwen2.5-0.5B-Instruct",
    "22942cb7d7ba4cc81bb4673549ca4d4614469b5e",
  ],
};
for (const name of process.argv.slice(2)) {
  const [repo, revision] = models[name];
  const dir = path.resolve(".codeatlas/models", name);
  fs.mkdirSync(path.join(dir, "onnx"), { recursive: true });
  for (const file of [
    "config.json",
    "tokenizer.json",
    "tokenizer_config.json",
    ...(name === "benchmark" ? ["generation_config.json"] : []),
    "onnx/model_quantized.onnx",
  ]) {
    const destination = path.join(dir, file);
    if (fs.existsSync(destination)) continue;
    console.log(repo, file);
    execFileSync(
      "curl",
      [
        "-fsSL",
        "--retry",
        "3",
        "--output",
        destination + ".part",
        "https://huggingface.co/" + repo + "/resolve/" + revision + "/" + file,
      ],
      { stdio: "inherit" },
    );
    fs.renameSync(destination + ".part", destination);
  }
}
