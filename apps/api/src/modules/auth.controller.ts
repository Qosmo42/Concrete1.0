import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { DatabaseService } from '../db/database.service.js';
import { RedisService } from '../infra/redis.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { AuditService } from '../common/audit.service.js';
import { Public, roleToScopes } from '../common/auth.types.js';
import { AuthenticatedRequest, extractClientIp } from '../common/auth.guard.js';

const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入登录用户名').max(80),
  password: z.string().min(4, '密码长度至少为 4 位').max(128),
});

const changePasswordSchema = z.object({
  oldPassword: z.string().min(4, '请输入当前密码'),
  newPassword: z.string().min(8, '新密码长度至少为 8 位').max(128),
});

@ApiTags('auth')
@Controller('v1/auth')
export class AuthController {
  constructor(
    private readonly db: DatabaseService,
    private readonly redis: RedisService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Post('login')
  async login(
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || '请输入有效的用户名和密码';
      throw new BadRequestException(firstErr);
    }
    const username = parsed.data.username.trim().toLowerCase();
    const clientIp = extractClientIp(req);

    const rl = await this.redis.checkRateLimit(`login:${clientIp}:${username}`, 12, 300);
    if (!rl.allowed) {
      throw new HttpException('登录尝试过于频繁，请 5 分钟后再试', HttpStatus.TOO_MANY_REQUESTS);
    }

    const userRes = await this.db.pool.query(
      `SELECT id, tenant_id, username, name, password_hash, role, status
       FROM admin_users
       WHERE LOWER(username) = $1
       LIMIT 1`,
      [username],
    );
    const user = userRes.rows[0];
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 180);

    if (!user || user.status !== 'active' || !this.crypto.verifyPassword(parsed.data.password, user.password_hash)) {
      if (user) {
        const reason = user.status !== 'active' ? '账号已停用' : '密码错误';
        await this.audit.log({
          actor: {
            actorType: 'admin',
            actorId: String(user.id),
            actorLabel: String(user.name),
            tenantId: String(user.tenant_id),
            ip: clientIp,
          },
          action: 'auth.login_failed',
          resourceType: 'admin_user',
          resourceId: String(user.id),
          summary: `用户 ${user.username} 登录失败（${reason}）`,
          meta: { result: 'failed', reason, username: user.username, userAgent },
        });
      }
      throw new UnauthorizedException(user?.status === 'disabled' ? '该账号已被停用，请联系管理员' : '用户名或密码错误');
    }

    await this.db.pool.query(`UPDATE admin_users SET last_login_at = NOW() WHERE id = $1`, [user.id]);

    const token = this.crypto.signJwt({
      sub: String(user.id),
      username: String(user.username),
      name: String(user.name),
      role: user.role,
      tenantId: String(user.tenant_id),
    });

    res.cookie('omnidesk_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    await this.audit.log({
      actor: {
        actorType: 'admin',
        actorId: String(user.id),
        actorLabel: String(user.name),
        tenantId: String(user.tenant_id),
        ip: clientIp,
      },
      action: 'auth.login',
      resourceType: 'admin_user',
      resourceId: String(user.id),
      summary: `用户 ${user.username} 成功登录管理后台`,
      meta: { result: 'success', username: user.username, role: user.role, userAgent },
    });

    return {
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        scopes: roleToScopes(String(user.role)),
      },
    };
  }

  @Public()
  @Post('logout')
  async logout(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    // Record logout event if a valid session JWT is present
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookieMatch = (req.headers.cookie || '').match(/(?:^|;\s*)omnidesk_session=([^;]+)/);
    const jwtToken = bearer || (cookieMatch ? decodeURIComponent(cookieMatch[1]) : '');
    if (jwtToken) {
      const payload = this.crypto.verifyJwt(jwtToken);
      if (payload) {
        await this.audit.log({
          actor: {
            actorType: 'admin',
            actorId: payload.sub,
            actorLabel: payload.name,
            tenantId: payload.tenantId,
            ip: extractClientIp(req),
          },
          action: 'auth.logout',
          resourceType: 'admin_user',
          resourceId: payload.sub,
          summary: `用户 ${payload.username || payload.name} 退出管理后台`,
        });
      }
    }
    res.clearCookie('omnidesk_session', { path: '/' });
    return { ok: true };
  }

  @Get('me')
  async me(@Req() req: AuthenticatedRequest) {
    const actor = req.actor;
    return {
      actor: actor
        ? {
            actorType: actor.actorType,
            id: actor.actorId,
            username: actor.username || null,
            name: actor.actorLabel,
            role: actor.role,
            scopes: actor.scopes,
          }
        : null,
    };
  }

  @Patch('password')
  async changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const actor = req.actor;
    if (!actor || actor.actorType !== 'admin' || actor.actorId === 'dev-bypass') {
      throw new UnauthorizedException('仅已登录用户可修改密码');
    }
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || '密码格式不符合要求';
      throw new BadRequestException(firstErr);
    }
    if (parsed.data.newPassword === parsed.data.oldPassword) {
      throw new BadRequestException('新密码不能与当前密码相同');
    }

    const cur = await this.db.pool.query(
      `SELECT id, tenant_id, username, name, role, password_hash FROM admin_users WHERE id = $1`,
      [actor.actorId],
    );
    const user = cur.rows[0];
    if (!user || !this.crypto.verifyPassword(parsed.data.oldPassword, user.password_hash)) {
      throw new BadRequestException('当前密码不正确');
    }
    const changedAt = new Date();
    await this.db.pool.query(
      `UPDATE admin_users
       SET password_hash = $1, password_updated_at = $2::timestamptz, updated_at = NOW()
       WHERE id = $3`,
      [this.crypto.hashPassword(parsed.data.newPassword), changedAt.toISOString(), actor.actorId],
    );

    // Issue a fresh JWT for the current session so the user stays logged in while older sessions are invalidated
    const token = this.crypto.signJwt({
      sub: String(user.id),
      username: String(user.username),
      name: String(user.name),
      role: user.role,
      tenantId: String(user.tenant_id),
    });
    res.cookie('omnidesk_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    await this.audit.log({
      actor,
      action: 'auth.change_password',
      resourceType: 'admin_user',
      resourceId: actor.actorId,
      summary: `用户 ${actor.actorLabel} 修改了个人登录密码（历史会话已失效）`,
      meta: { passwordUpdatedAt: changedAt.toISOString() },
    });
    return { ok: true, token };
  }
}
