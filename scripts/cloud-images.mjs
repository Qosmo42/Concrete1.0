import { Daytona, Image } from "@daytonaio/sdk";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { singerImage } from "./daytona.mjs";

function writerImage() {
  // The published linux_x86_64 wheel links musl. Build for Debian's glibc instead.
  const source =
    "https://files.pythonhosted.org/packages/d7/0f/b26ceec20294f5d592ac137ccc2f10e91fa1f35bb8555906b5718a625ac1/llama_cpp_python-0.3.19.tar.gz#sha256=6816e4a0a74ae9a356e7a0546e13147543f01f695c86a28d940e4b86519acf13";
  const model =
    "https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf";
  const hash =
    "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597";
  const image = Image.base("python:3.12-slim-bookworm")
    .workdir("/app")
    .runCommands(
      "apt-get update && apt-get install -y --no-install-recommends curl libgomp1 build-essential cmake ninja-build && rm -rf /var/lib/apt/lists/*",
      "CMAKE_BUILD_PARALLEL_LEVEL=3 CMAKE_ARGS='-DGGML_NATIVE=OFF -DGGML_AVX2=ON -DLLAMA_CURL=OFF' pip install --no-cache-dir '" +
        source +
        "' && python -c 'from llama_cpp import Llama'",
      `curl -fsSL --retry 2 '${model}' -o writer.gguf && echo '${hash}  writer.gguf' | sha256sum -c -`,
      "mkdir -p /app/input",
    );
  for (const file of ["fit", "director", "cloud_lyrics"])
    image.addLocalFile(`workers/audio/${file}.py`, `/app/${file}.py`);
  return image;
}

if (import.meta.main) {
  const kind = process.argv[2];
  if (!["lyrics", "audio"].includes(kind))
    throw Error("Specify lyrics or audio");
  const apiKey =
    process.env.DAYTONA_API_KEY ||
    parseEnv(readFileSync(".env", "utf8")).DAYTONA_API_KEY;
  if (!apiKey) throw Error("Missing Daytona key");
  const daytona = new Daytona({ apiKey });
  const name = kind === "lyrics" ? "bakaraoke-lyrics-v4" : "bakaraoke-audio-v1";
  const image = kind === "lyrics" ? writerImage() : singerImage();
  try {
    const snapshot = await daytona.snapshot.create(
      {
        name,
        image,
        resources: { cpu: 4, memory: kind === "lyrics" ? 6 : 4, disk: 10 },
      },
      { timeout: 900 },
    );
    console.log(name, snapshot.state);
  } catch (error) {
    console.error(
      name,
      error.name,
      error.statusCode,
      String(error.message)
        .replace(/https?:\S+|[\w-]{28,}|\S+@\S+/g, "[redacted]")
        .slice(-400),
    );
    process.exitCode = 1;
  }
}
