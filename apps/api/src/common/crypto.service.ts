import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import net from 'node:net';

export interface AdminJwtPayload {
  sub: string;
  username: string;
  name: string;
  role: 'super_admin' | 'ops' | 'agent';
  tenantId: string;
  iat: number;
  exp: number;
}

@Injectable()
export class CryptoService {
  private readonly masterKey: Buffer;
  private readonly jwtSecret: string;

  constructor() {
    const isProd = process.env.NODE_ENV === 'production';
    const rawMaster =
      process.env.APP_MASTER_KEY || 'omnidesk_dev_master_key_replace_in_prod_32bytes';
    const rawJwt =
      process.env.JWT_SECRET || 'omnidesk_dev_jwt_secret_replace_in_prod';
    const rawInternal =
      process.env.INTERNAL_API_TOKEN || 'omnidesk_dev_internal_token_replace_in_prod';

    if (isProd) {
      const weakKeys: string[] = [];
      if (rawMaster.startsWith('omnidesk_dev_') || rawMaster.length < 24) {
        weakKeys.push('APP_MASTER_KEY');
      }
      if (rawJwt.startsWith('omnidesk_dev_') || rawJwt.length < 24) {
        weakKeys.push('JWT_SECRET');
      }
      if (rawInternal.startsWith('omnidesk_dev_') || rawInternal.length < 16) {
        weakKeys.push('INTERNAL_API_TOKEN');
      }
      if (weakKeys.length > 0) {
        throw new Error(
          `[omnidesk-security] 生产环境禁止使用默认开发弱密钥，请在 .env 中配置高强度随机密钥: ${weakKeys.join(', ')}`,
        );
      }
    }

    this.masterKey = crypto.createHash('sha256').update(rawMaster, 'utf8').digest();
    this.jwtSecret = rawJwt;
  }

  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.masterKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  decrypt(ciphertext: string): string {
    if (!ciphertext) return '';
    if (!ciphertext.startsWith('v1:')) {
      return ciphertext;
    }
    const parts = ciphertext.split(':');
    if (parts.length !== 4) {
      throw new Error('Invalid encrypted payload format');
    }
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const data = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.masterKey, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }

  maskSecret(secret: string): string {
    const trimmed = secret.trim();
    if (!trimmed) return '';
    if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}****`;
    return `${trimmed.slice(0, 5)}****${trimmed.slice(-4)}`;
  }

  sha256Hex(input: string | Buffer): string {
    return crypto.createHash('sha256').update(input).digest('hex');
  }

  hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `scrypt:${salt}:${derived}`;
  }

  verifyPassword(password: string, stored: string): boolean {
    const parts = stored.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  signJwt(payload: Omit<AdminJwtPayload, 'iat' | 'exp'>, ttlSec = 60 * 60 * 24 * 7): string {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const fullPayload: AdminJwtPayload = {
      ...payload,
      iat: now,
      exp: now + ttlSec,
    };
    const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.jwtSecret)
      .update(`${header}.${body}`)
      .digest('base64url');
    return `${header}.${body}.${sig}`;
  }

  verifyJwt(token: string): AdminJwtPayload | null {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      const [header, body, sig] = parts;
      const expected = crypto
        .createHmac('sha256', this.jwtSecret)
        .update(`${header}.${body}`)
        .digest('base64url');
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
      const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AdminJwtPayload;
      if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  validateExternalUrl(rawUrl: string): { ok: boolean; reason?: string; normalized?: string } {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      return { ok: false, reason: 'URL 格式无效，请填写完整的 http(s) 地址' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, reason: '仅支持 http:// 或 https:// 协议' };
    }
    const allowPrivate = process.env.ALLOW_PRIVATE_AI_ENDPOINTS === 'true';
    const host = parsed.hostname.toLowerCase();
    // Always block cloud metadata IP
    if (host === '169.254.169.254' || host === 'metadata.google.internal') {
      return { ok: false, reason: '安全策略禁止访问云元数据地址' };
    }
    // Narrow allowlist for OmniDesk's own gateway /healthz self-probe endpoint (never weakens SSRF for other local paths/ports)
    const normalizedCandidate = parsed.toString().replace(/\/+$/, '');
    const selfHealthAllowlist = new Set(
      [
        process.env.SELF_HEALTH_URL,
        process.env.PUBLIC_BASE_URL ? `${process.env.PUBLIC_BASE_URL.replace(/\/+$/, '')}/healthz` : null,
        'http://127.0.0.1:8788/healthz',
        'http://localhost:8788/healthz',
      ]
        .filter((u): u is string => Boolean(u && u.trim()))
        .map((u) => u.trim().replace(/\/+$/, '')),
    );
    if (selfHealthAllowlist.has(normalizedCandidate)) {
      return { ok: true, normalized: normalizedCandidate };
    }
    if (!allowPrivate) {
      if (
        host === 'localhost' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        host === '::1'
      ) {
        return {
          ok: false,
          reason: '默认安全策略禁止内网地址（如需连接本地 Ollama/vLLM，请开启 ALLOW_PRIVATE_AI_ENDPOINTS=true）',
        };
      }
      const ipType = net.isIP(host);
      if (ipType === 4) {
        const octets = host.split('.').map(Number);
        const isPriv =
          octets[0] === 10 ||
          octets[0] === 127 ||
          (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
          (octets[0] === 192 && octets[1] === 168) ||
          (octets[0] === 169 && octets[1] === 254);
        if (isPriv) {
          return {
            ok: false,
            reason: '默认安全策略禁止访问私有网段 IP（可开启 ALLOW_PRIVATE_AI_ENDPOINTS=true）',
          };
        }
      }
    }
    return { ok: true, normalized: parsed.toString().replace(/\/+$/, '') };
  }
}
