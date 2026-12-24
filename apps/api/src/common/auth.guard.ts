import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { CryptoService } from './crypto.service.js';
import {
  CliScope,
  IS_PUBLIC_KEY,
  REQUIRED_SCOPES_KEY,
  RequestActor,
  roleToScopes,
} from './auth.types.js';

export type AuthenticatedRequest = Request & { actor?: RequestActor };

function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function extractClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const ip = extractClientIp(req);
    const requiredScopes =
      this.reflector.getAllAndOverride<CliScope[]>(REQUIRED_SCOPES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || [];

    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    // 1. CLI Device Token (omd_dev_...)
    if (bearer.startsWith('omd_dev_')) {
      const tokenHash = this.crypto.sha256Hex(bearer);
      const revokedFlag = await this.redis.client
        .get(`cli:revoked:${tokenHash}`)
        .catch(() => null);
      if (revokedFlag) {
        throw new UnauthorizedException('CLI 设备令牌已被吊销，请重新执行 omnidesk auth login');
      }

      const devRes = await this.db.pool.query(
        `SELECT id, tenant_id, name, scopes, status FROM cli_devices WHERE token_hash = $1`,
        [tokenHash],
      );
      const dev = devRes.rows[0];
      if (!dev || dev.status !== 'active') {
        throw new UnauthorizedException('CLI 设备令牌无效或已吊销');
      }

      const scopes = (Array.isArray(dev.scopes) ? dev.scopes : []) as CliScope[];
      this.assertScopes(scopes, requiredScopes);

      req.actor = {
        actorType: 'cli_device',
        actorId: String(dev.id),
        actorLabel: `CLI:${dev.name}`,
        role: 'cli',
        scopes,
        tenantId: String(dev.tenant_id),
        deviceId: String(dev.id),
        ip,
      };

      // Non-blocking last_used update
      this.db.pool
        .query(`UPDATE cli_devices SET last_used_at = NOW(), last_ip = $1 WHERE id = $2`, [
          ip,
          dev.id,
        ])
        .catch(() => {});

      return true;
    }

    // 2. Admin JWT (Bearer or HttpOnly Cookie)
    const cookies = parseCookieHeader(req.headers.cookie);
    const jwtToken = bearer || cookies['omnidesk_session'] || '';
    if (jwtToken) {
      const payload = this.crypto.verifyJwt(jwtToken);
      if (payload) {
        const userRes = await this.db.pool.query(
          `SELECT id, tenant_id, username, name, role, status, password_updated_at FROM admin_users WHERE id = $1`,
          [payload.sub],
        );
        const user = userRes.rows[0];
        if (user && user.status === 'active') {
          if (user.password_updated_at) {
            const pwdChangedSec = Math.floor(new Date(user.password_updated_at).getTime() / 1000);
            if (payload.iat < pwdChangedSec) {
              throw new UnauthorizedException('密码已变更，请使用新密码重新登录');
            }
          }
          const scopes = roleToScopes(String(user.role));
          this.assertScopes(scopes, requiredScopes);
          req.actor = {
            actorType: 'admin',
            actorId: String(user.id),
            actorLabel: String(user.name),
            role: user.role as RequestActor['role'],
            scopes,
            tenantId: String(user.tenant_id),
            username: String(user.username || ''),
            ip,
          };
          return true;
        }
      }
      throw new UnauthorizedException('登录状态已过期，请重新登录');
    }

    // 3. Explicit local dev bypass (strictly forbidden in production)
    if (process.env.AUTH_DEV_BYPASS === 'true' && process.env.NODE_ENV !== 'production') {
      req.actor = {
        actorType: 'admin',
        actorId: 'dev-bypass',
        actorLabel: '本地开发管理员',
        role: 'super_admin',
        scopes: ['read', 'ops:write', 'web:deploy', 'auth:admin'],
        tenantId: DEFAULT_TENANT_ID,
        username: process.env.ADMIN_INIT_USERNAME || 'admin',
        ip,
      };
      return true;
    }

    throw new UnauthorizedException('请先登录猎看Agent客服系统（AIChat）管理后台或使用有效的 CLI 设备令牌');
  }

  private assertScopes(granted: CliScope[], required: CliScope[]) {
    if (!required.length) return;
    for (const s of required) {
      if (!granted.includes(s)) {
        throw new ForbiddenException(`缺少必要权限域: ${s}`);
      }
    }
  }
}
