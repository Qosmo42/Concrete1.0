import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPayload,
  parseColor,
  parseField,
  PayloadError,
  sendWebhook,
  SendError,
} from "../dist/index.js";

test("parseColor accepts names and hex", () => {
  assert.equal(parseColor("green"), 0x57f287);
  assert.equal(parseColor("#57F287"), 0x57f287);
  assert.equal(parseColor("57f287"), 0x57f287);
  assert.throws(() => parseColor("notacolor"), PayloadError);
});

test("parseField splits name/value and inline flag", () => {
  assert.deepEqual(parseField("Status=passing"), {
    name: "Status",
    value: "passing",
    inline: false,
  });
  assert.deepEqual(parseField("Branch=main=inline"), {
    name: "Branch",
    value: "main",
    inline: true,
  });
  assert.throws(() => parseField("novalue"), PayloadError);
});

test("buildPayload builds a plain content message", () => {
  assert.deepEqual(buildPayload({ content: "hello" }), { content: "hello" });
});

test("buildPayload builds an embed with color and fields", () => {
  const p = buildPayload({
    title: "Backup",
    description: "OK",
    color: "green",
    fields: [{ name: "Host", value: "vps1", inline: true }],
    timestamp: false,
  });
  assert.equal(p.embeds.length, 1);
  assert.equal(p.embeds[0].title, "Backup");
  assert.equal(p.embeds[0].color, 0x57f287);
  assert.deepEqual(p.embeds[0].fields, [
    { name: "Host", value: "vps1", inline: true },
  ]);
});

test("buildPayload rejects empty input", () => {
  assert.throws(() => buildPayload({}), PayloadError);
});

test("sendWebhook rejects a non-Discord URL", async () => {
  await assert.rejects(
    () => sendWebhook("https://example.com/hook", { content: "x" }),
    SendError,
  );
});

test("sendWebhook posts JSON to a valid webhook URL (mocked fetch)", async () => {
  let captured;
  const fakeFetch = async (url, init) => {
    captured = { url, init };
    return { ok: true, status: 204, text: async () => "" };
  };
  const res = await sendWebhook(
    "https://discord.com/api/webhooks/123/abc",
    { content: "hi" },
    { fetchImpl: fakeFetch },
  );
  assert.equal(res.status, 204);
  assert.equal(captured.init.method, "POST");
  assert.equal(JSON.parse(captured.init.body).content, "hi");
});

test("sendWebhook surfaces Discord error responses", async () => {
  const fakeFetch = async () => ({
    ok: false,
    status: 400,
    text: async () => '{"message":"bad"}',
  });
  await assert.rejects(
    () =>
      sendWebhook(
        "https://discord.com/api/webhooks/1/x",
        { content: "x" },
        { fetchImpl: fakeFetch },
      ),
    /HTTP 400/,
  );
});
