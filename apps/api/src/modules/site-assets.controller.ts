import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import crypto from 'node:crypto';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { StorageService } from '../infra/storage.service.js';
import { AuditService } from '../common/audit.service.js';
import { Public, RequireScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ASSET_FILE_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp|gif|ico)$/i;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB

interface DetectedImageType {
  ext: 'png' | 'jpg' | 'webp' | 'gif' | 'ico';
  contentType: string;
}

/**
 * Inspects file magic bytes to validate genuine raster images and strictly reject SVG/HTML/scripts.
 */
function detectSafeImageType(buf: Buffer): DetectedImageType | null {
  if (!buf || buf.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', contentType: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', contentType: 'image/jpeg' };
  }

  // GIF: GIF87a / GIF89a
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { ext: 'gif', contentType: 'image/gif' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: 'webp', contentType: 'image/webp' };
  }

  // ICO: 00 00 01 00
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return { ext: 'ico', contentType: 'image/x-icon' };
  }

  return null;
}

function contentTypeByFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  return 'application/octet-stream';
}

@ApiTags('site-assets')
@Controller('v1')
export class SiteAssetsController {
  constructor(
    private readonly db: DatabaseService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  @RequireScopes('ops:write')
  @Post('sites/:id/assets/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_IMAGE_BYTES },
    }),
  )
  async uploadBrandAsset(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) {
      throw new BadRequestException('Invalid site id format');
    }
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('请上传有效的图片文件（PNG / JPG / WebP / GIF / ICO，≤ 2MB）');
    }
    if (file.buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException('图片体积不能超过 2MB');
    }

    const detected = detectSafeImageType(file.buffer);
    if (!detected) {
      throw new BadRequestException(
        '仅支持 PNG、JPG、WebP、GIF、ICO 位图格式（出于安全原因禁止上传 SVG 或脚本文件）',
      );
    }

    const siteRes = await this.db.pool.query(
      `SELECT id, name FROM sites WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, DEFAULT_TENANT_ID],
    );
    if (!siteRes.rows[0]) {
      throw new NotFoundException('Site not found');
    }

    const filename = `${crypto.randomUUID()}.${detected.ext}`;
    const objectKey = `sites/${id}/brand/${filename}`;
    try {
      await this.storage.putBufferObject(objectKey, file.buffer, detected.contentType);
    } catch {
      throw new BadRequestException('对象存储服务暂不可用，图片上传失败，请稍后重试');
    }

    const publicUrl = `/api/v1/public/site-assets/${id}/${filename}`;
    await this.audit.log({
      actor: req.actor,
      action: 'sites.assets.upload',
      resourceType: 'site',
      resourceId: id,
      summary: `为站点「${siteRes.rows[0].name}」上传品牌图片素材 (${detected.ext}, ${Math.round(file.buffer.length / 1024)}KB)`,
    });

    return {
      url: publicUrl,
      filename,
      contentType: detected.contentType,
      size: file.buffer.length,
    };
  }

  @Public()
  @Get('public/site-assets/:siteId/:filename')
  async getPublicBrandAsset(
    @Param('siteId') siteId: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    if (!UUID_RE.test(siteId) || !ASSET_FILE_RE.test(filename)) {
      throw new NotFoundException('Asset not found');
    }
    const objectKey = `sites/${siteId}/brand/${filename}`;
    try {
      const buf = await this.storage.getBufferObject(objectKey);
      res.setHeader('Content-Type', contentTypeByFilename(filename));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.status(200).send(buf);
    } catch {
      throw new NotFoundException('Asset not found');
    }
  }
}
