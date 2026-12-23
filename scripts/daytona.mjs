import { Image } from "@daytonaio/sdk";
import { voices } from "./shortlist.mjs";

// Only runtime code belongs in the reusable image. Packs are per-job uploads.
export function singerImage() {
  const image = Image.base("python:3.12-slim-bookworm")
    .workdir("/app")
    .runCommands(
      "apt-get update && apt-get install -y --no-install-recommends curl ffmpeg libgomp1 && rm -rf /var/lib/apt/lists/*",
      "pip install --no-cache-dir uv==0.9.18 && mkdir -p /app/input",
    )
    .addLocalFile(
      "workers/audio/setup-voice.sh",
      "/app/workers/audio/setup-voice.sh",
    )
    .runCommands("bash /app/workers/audio/setup-voice.sh");
  for (const name of ["render", "director", "delivery", "fit", "chorus"]) {
    const path = `workers/audio/${name}.py`;
    image.addLocalFile(path, `/app/${path}`);
  }
  return image;
}

export async function renderDaytona(client, job, pack) {
  const voice = voices.find((v) => v.id === job.singer);
  if (!voice) throw Error("Unknown singer");
  const lines = pack.score.lines.map(({ notes }) => ({
    notes: notes.map(({ start_frame, end_frame, key }) => ({
      start_frame,
      end_frame,
      key,
    })),
  }));
  const sandbox = await client.create(
    {
      image: singerImage(),
      resources: { cpu: 4, memory: 4, disk: 10 },
      ephemeral: true,
      autoStopInterval: 5,
      networkBlockAll: true,
      public: false,
    },
    { timeout: 100 },
  );
  try {
    await sandbox.fs.uploadFiles(
      [
        { source: pack.backing, destination: "/app/input/backing.wav" },
        {
          source: Buffer.from(JSON.stringify({ lines })),
          destination: "/app/input/score.json",
        },
        {
          source: Buffer.from(JSON.stringify(job.lines.map((l) => l.ja))),
          destination: "/app/input/readings.json",
        },
      ],
      20,
    );
    const result = await sandbox.process.executeCommand(
      `tmp/voicevox/.venv/bin/python workers/audio/render.py input --out output --draft --singer ${voice.id} < input/readings.json`,
      "/app",
      undefined,
      120,
    );
    if (result.exitCode !== 0) throw Error("Daytona render failed");
    const audio = await sandbox.fs.downloadFile("/app/output/draft.mp3", 15);
    if (
      audio.length > 8 * 1024 * 1024 ||
      audio.toString("ascii", 0, 3) !== "ID3"
    )
      throw Error("Invalid Daytona mix");
    return audio;
  } finally {
    await client.delete(sandbox, 10);
  }
}
