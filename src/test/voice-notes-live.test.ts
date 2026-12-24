// @vitest-environment node
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { transcribeVoiceRecording } from "@/lib/voice-notes.server";

it.skipIf(!process.env["VOICE_NOTE_TEST_AUDIO"])("transcribes the existing non-personal MickeyRadio sample", async () => {
  const bytes = await readFile(process.env["VOICE_NOTE_TEST_AUDIO"]!);
  const result = await transcribeVoiceRecording(new File([bytes], "fixture.mp3", { type: "audio/mpeg" }));
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Fixture transcription did not complete");
  expect(/mickey\s?radio/i.test(result.transcript)).toBe(true);
}, 60000);