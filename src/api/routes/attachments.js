// /api/attachments/:id: streams a customer's file (photo, voice, document) from Telegram.
// The browser never sees Telegram's file URL, because it contains the bot token.
import { Router } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { prisma } from '../../db.js';
import { HttpError, notFound, parse, bigintIdParams } from '../http.js';
import { fetchTelegramFile } from '../../bot/telegramFiles.js';

// Telegram does not always give a mime type; these are its usual formats.
const DEFAULT_TYPES = {
  PHOTO: 'image/jpeg',
  STICKER: 'image/webp',
  VOICE: 'audio/ogg',
  VIDEO_NOTE: 'video/mp4',
};

// Only media is shown inline. Anything else (HTML, PDF, SVG, ...) is forced to
// download, so a customer's file can never run as a page on our domain.
const isInlineSafe = (type) => /^(image|audio|video)\//.test(type) && type !== 'image/svg+xml';

function contentDisposition(inline, fileName) {
  const kind = inline ? 'inline' : 'attachment';
  return fileName ? `${kind}; filename*=UTF-8''${encodeURIComponent(fileName)}` : kind;
}

const download = (bot) => async (req, res) => {
  const { id } = parse(bigintIdParams, req.params);
  const attachment = await prisma.attachment.findUnique({
    where: { id },
    select: { fileId: true, mimeType: true, fileName: true, message: { select: { type: true } } },
  });
  if (!attachment) throw notFound('Attachment');

  let file;
  try {
    file = await bot.api.getFile(attachment.fileId);
  } catch (err) {
    if (/too big/i.test(err?.description ?? '')) {
      throw new HttpError(413, 'file_too_big', 'Telegram bots can only download files up to 20 MB');
    }
    throw err;
  }

  const upstream = await fetchTelegramFile(file.file_path);
  const type =
    attachment.mimeType ?? DEFAULT_TYPES[attachment.message.type] ?? 'application/octet-stream';
  const inline = isInlineSafe(type);

  res.set({
    'Content-Type': type,
    'Content-Disposition': contentDisposition(inline, attachment.fileName),
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  });
  const length = upstream.headers.get('content-length');
  if (length) res.set('Content-Length', length);

  await pipeline(Readable.fromWeb(upstream.body), res);
};

export function attachmentRoutes({ bot }) {
  const router = Router();
  router.get('/:id', download(bot));
  return router;
}
