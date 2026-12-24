// @vitest-environment node
import { expect, it } from "vitest";
import { fetchSourceResponse } from "@/lib/source-fetch.server";

// Invalid transcript deliberately prevents note creation while checking production auth.
it.skipIf(!(process.env["MICKEYNOTES_CAPTURE_KEY"] || process.env["MICKEYNOTES_VOICE_NOTE_KEY"]))("the published capture API accepts the separate key and refuses empty text", async () => {
  const url = "https://mickeynotes.com/api/public/radio-capture/v1/voice-notes";
  const request = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ capture_id: crypto.randomUUID(), transcript: "" }), signal: AbortSignal.timeout(15000) };
  const anonymous = await fetchSourceResponse(url, request);
  expect(anonymous.status).toBe(401); await anonymous.body?.cancel();
  const authorized = await fetchSourceResponse(url, { ...request, headers: { ...request.headers, Authorization: `Bearer ${process.env["MICKEYNOTES_CAPTURE_KEY"] || process.env["MICKEYNOTES_VOICE_NOTE_KEY"]}` } });
  expect(authorized.status).toBe(400); await authorized.body?.cancel();
}, 40000);