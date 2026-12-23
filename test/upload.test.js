import test from "node:test";
import assert from "node:assert/strict";
import { env } from "../src/config/env.js";
import { parseImagePayload, uploadImageToImgbb } from "../src/modules/upload/upload.service.js";

const PNG_1X1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("parseImagePayload accepts a data-URL image and detects its real type", () => {
  const parsed = parseImagePayload(`data:image/png;base64,${PNG_1X1}`);
  assert.equal(parsed.mime, "image/png");
  assert.equal(parsed.base64, PNG_1X1);
  assert.ok(parsed.bytes > 0);
});

test("parseImagePayload rejects missing, non-base64 and disguised non-image content", () => {
  assert.throws(() => parseImagePayload(""), (error) => error.statusCode === 400);
  assert.throws(() => parseImagePayload("not-an-image!"), (error) => error.statusCode === 400);
  const disguised = Buffer.from("<html>hello</html>").toString("base64");
  assert.throws(
    () => parseImagePayload(`data:image/png;base64,${disguised}`),
    (error) => error.statusCode === 400 && /Only JPG, PNG, WebP or GIF/.test(error.message),
  );
});

test("parseImagePayload enforces the 5 MB upload limit", () => {
  const tooBig = Buffer.alloc(5 * 1024 * 1024 + 16, 0xff).toString("base64");
  assert.throws(
    () => parseImagePayload(tooBig),
    (error) => error.statusCode === 400 && /too large/i.test(error.message),
  );
});

test("uploadImageToImgbb explains when IMGBB_API_KEY is missing", async () => {
  const previousKey = env.imgbbKey;
  env.imgbbKey = "";
  try {
    await assert.rejects(
      () => uploadImageToImgbb(`data:image/png;base64,${PNG_1X1}`),
      (error) => error.statusCode === 503 && /IMGBB_API_KEY/.test(error.message),
    );
  } finally {
    env.imgbbKey = previousKey;
  }
});

test("uploadImageToImgbb posts the base64 image to ImgBB and maps the response", async () => {
  const previousKey = env.imgbbKey;
  const previousFetch = globalThis.fetch;
  env.imgbbKey = "test-key";
  let captured = null;
  globalThis.fetch = async (url, options) => {
    captured = { url, options };
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          url: "https://i.ibb.co/demo/mango.jpg",
          display_url: "https://i.ibb.co/demo/mango.jpg",
          thumb: { url: "https://i.ibb.co/demo/thumb.jpg" },
          id: "demo123",
          width: 1600,
          height: 1000,
          size: 123456,
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  try {
    const result = await uploadImageToImgbb(`data:image/png;base64,${PNG_1X1}`, "Mango batch");
    assert.match(captured.url, /^https:\/\/api\.imgbb\.com\/1\/upload\?key=test-key$/);
    assert.equal(captured.options.method, "POST");
    assert.ok(captured.options.body instanceof FormData);
    assert.equal(captured.options.body.get("image"), PNG_1X1);
    assert.equal(captured.options.body.get("name"), "Mango batch");
    assert.equal(result.url, "https://i.ibb.co/demo/mango.jpg");
    assert.equal(result.thumbUrl, "https://i.ibb.co/demo/thumb.jpg");
    assert.equal(result.width, 1600);
  } finally {
    globalThis.fetch = previousFetch;
    env.imgbbKey = previousKey;
  }
});
