import { env } from "../../config/env.js";
import { ApiError, badRequest } from "../../utils/ApiError.js";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DATA_URL_PATTERN = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,(.+)$/i;

function detectMime(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (buffer.length >= 6) {
    const head = buffer.subarray(0, 6).toString("ascii");
    if (head === "GIF87a" || head === "GIF89a") return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return "";
}

/** Validate a base64 / data-URL image before it is sent to ImgBB. */
export function parseImagePayload(image) {
  if (typeof image !== "string" || !image.trim()) {
    throw badRequest("Choose an image file to upload");
  }

  const value = image.trim();
  const match = value.match(DATA_URL_PATTERN);
  const base64 = match ? match[2] : value;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64.replace(/\s+/g, ""))) {
    throw badRequest("The uploaded image data is not valid base64");
  }

  const buffer = Buffer.from(base64.replace(/\s+/g, ""), "base64");
  if (!buffer.length) throw badRequest("The image file is empty");
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw badRequest("Image is too large. Please upload a file up to 5 MB.");
  }

  const mime = detectMime(buffer);
  if (!mime) {
    throw badRequest("Only JPG, PNG, WebP or GIF images are allowed");
  }

  return {
    base64: buffer.toString("base64"),
    mime,
    bytes: buffer.length,
  };
}

/** Upload a validated image to ImgBB and return the hosted URLs. */
export async function uploadImageToImgbb(image, name = "") {
  const { base64 } = parseImagePayload(image);

  if (!env.imgbbKey) {
    throw new ApiError(
      503,
      "Image upload is not configured yet. Add IMGBB_API_KEY to the server environment and restart the API.",
    );
  }

  const form = new FormData();
  form.append("image", base64);
  if (typeof name === "string" && name.trim()) {
    form.append("name", name.trim().slice(0, 80));
  }

  let response;
  try {
    response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.imgbbKey)}`, {
      method: "POST",
      body: form,
    });
  } catch {
    throw new ApiError(502, "Could not reach ImgBB. Please check the connection and try again.");
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || !payload?.success || !payload?.data?.url) {
    const reason = payload?.error?.message || `ImgBB returned HTTP ${response.status}`;
    throw new ApiError(502, `ImgBB upload failed: ${reason}`);
  }

  return {
    url: payload.data.url,
    displayUrl: payload.data.display_url || payload.data.url,
    thumbUrl: payload.data.thumb?.url || payload.data.display_url || payload.data.url,
    id: payload.data.id || "",
    width: payload.data.width || null,
    height: payload.data.height || null,
    size: payload.data.size || null,
  };
}
