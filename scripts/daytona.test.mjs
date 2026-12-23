import { test } from "node:test";
import assert from "node:assert/strict";
import { renderDaytona } from "./daytona.mjs";

const notes = [{ start_frame: 0, end_frame: 100, key: 60, kana: "private" }];
const pack = {
  score: { title: "private", lines: [{ notes }] },
  backing: Buffer.from("RIFF"),
};
const job = { singer: 6000, lines: [{ ja: "ネコ", en: "private" }] };

test("remote singer gets only render inputs and is deleted even after failure", async () => {
  for (const exitCode of [0, 1]) {
    let deleted = false;
    const files = new Map();
    const mp3 = Buffer.from("ID3demo");
    const sandbox = {
      fs: {
        async uploadFiles(batch) {
          for (const file of batch) files.set(file.destination, file.source);
        },
        async downloadFile() {
          return mp3;
        },
      },
      process: {
        async executeCommand(command) {
          assert.doesNotMatch(command, /ネコ|private/);
          assert.match(command, /--singer 6000/);
          return { exitCode };
        },
      },
    };
    const client = {
      async create(options) {
        assert.equal(options.ephemeral, true);
        assert.equal(options.networkBlockAll, true);
        assert.equal(options.envVars, undefined);
        return sandbox;
      },
      async delete(value) {
        assert.equal(value, sandbox);
        deleted = true;
      },
    };
    const result = renderDaytona(client, job, pack);
    if (exitCode) await assert.rejects(result, /render failed/);
    else assert.deepEqual(await result, mp3);
    assert.equal(deleted, true);
    assert.equal(files.size, 3);
    assert.equal(files.get("/app/input/backing.wav"), pack.backing);
    assert.deepEqual(JSON.parse(files.get("/app/input/readings.json")), [
      "ネコ",
    ]);
    assert.deepEqual(JSON.parse(files.get("/app/input/score.json")), {
      lines: [{ notes: [{ start_frame: 0, end_frame: 100, key: 60 }] }],
    });
  }
});
