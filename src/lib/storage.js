import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { v2 as cloudinary } from "cloudinary";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50MB

const ALLOWED_MIME_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

const ALLOWED_VIDEO_TYPES = {
  "video/mp4": "mp4",
  "video/webm": "webm",
};

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function detectImageTypeFromMagicBytes(buffer) {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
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

  // WEBP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  // AVIF: .... "ftypavif" or "ftypavis"
  if (
    buffer.subarray(4, 8).toString("ascii") === "ftyp" &&
    (buffer.subarray(8, 12).toString("ascii") === "avif" ||
      buffer.subarray(8, 12).toString("ascii") === "avis")
  ) {
    return "image/avif";
  }

  return null;
}

export async function uploadImageAsset(file) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("No valid file provided.");
  }

  if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("Image must be between 1 byte and 5 MB.");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const detectedMime = detectImageTypeFromMagicBytes(buffer);
  if (!detectedMime || !ALLOWED_MIME_TYPES[detectedMime]) {
    throw new Error("Unsupported or invalid image file. Allowed formats: JPEG, PNG, WebP, AVIF.");
  }

  const ext = ALLOWED_MIME_TYPES[detectedMime];

  if (isCloudinaryConfigured()) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });

    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: "crescent-and-co",
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp", "avif"],
        },
        (error, result) => {
          if (error || !result) {
            reject(error || new Error("Cloudinary upload failed."));
          } else {
            resolve(result);
          }
        }
      );
      stream.end(buffer);
    });

    return {
      url: uploadResult.secure_url,
      publicId: uploadResult.public_id,
      storageProvider: "cloudinary",
      mimeType: detectedMime,
      sizeBytes: buffer.length,
      width: uploadResult.width ?? null,
      height: uploadResult.height ?? null,
    };
  }

  // Local storage fallback in public/uploads
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  await fs.mkdir(uploadsDir, { recursive: true });

  const uniqueName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const targetPath = path.join(uploadsDir, uniqueName);
  await fs.writeFile(targetPath, buffer);

  return {
    url: `/uploads/${uniqueName}`,
    publicId: null,
    storageProvider: "local",
    mimeType: detectedMime,
    sizeBytes: buffer.length,
    width: null,
    height: null,
  };
}

export async function deleteImageAsset(asset) {
  if (asset.storageProvider === "cloudinary" && asset.publicId && isCloudinaryConfigured()) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    await cloudinary.uploader.destroy(asset.publicId).catch(() => undefined);
    return;
  }

  if (asset.storageProvider === "local" && asset.url.startsWith("/uploads/")) {
    const filename = path.basename(asset.url);
    const localPath = path.join(process.cwd(), "public", "uploads", filename);
    await fs.unlink(localPath).catch(() => undefined);
  }
}

function detectVideoTypeFromMagicBytes(buffer) {
  if (buffer.length < 12) return null;

  // MP4: ....ftyp
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    return "video/mp4";
  }

  // WebM (EBML): 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return "video/webm";
  }

  return null;
}

export async function uploadVideoAsset(file) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("No valid video file provided.");
  }

  if (file.size === 0 || file.size > MAX_VIDEO_SIZE_BYTES) {
    throw new Error("Video must be between 1 byte and 50 MB.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectVideoTypeFromMagicBytes(buffer);
  if (!detectedMime || !ALLOWED_VIDEO_TYPES[detectedMime]) {
    throw new Error("Unsupported or invalid video file. Allowed formats: MP4, WebM.");
  }

  const ext = ALLOWED_VIDEO_TYPES[detectedMime];

  if (isCloudinaryConfigured()) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });

    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: "crescent-and-co/videos",
          resource_type: "video",
          allowed_formats: ["mp4", "webm"],
        },
        (error, result) => {
          if (error || !result) {
            reject(error || new Error("Cloudinary video upload failed."));
          } else {
            resolve(result);
          }
        }
      );
      stream.end(buffer);
    });

    return {
      url: uploadResult.secure_url,
      publicId: uploadResult.public_id,
      storageProvider: "cloudinary",
      mimeType: detectedMime,
      sizeBytes: buffer.length,
    };
  }

  const videosDir = path.join(process.cwd(), "public", "uploads", "videos");
  await fs.mkdir(videosDir, { recursive: true });
  const uniqueName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(videosDir, uniqueName), buffer);

  return {
    url: `/uploads/videos/${uniqueName}`,
    publicId: null,
    storageProvider: "local",
    mimeType: detectedMime,
    sizeBytes: buffer.length,
  };
}
