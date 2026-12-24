import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { DatabaseService, DEFAULT_TENANT_ID } from '../db/database.service.js';
import { CryptoService } from '../common/crypto.service.js';
import { AuditService } from '../common/audit.service.js';
import { RequireScopes, roleToScopes } from '../common/auth.types.js';
import type { AuthenticatedRequest } from '../common/auth.guard.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, '用户名长度至少为 2 位')
    .max(60, '用户名最多 60 位')
    .regex(/^[a-zA-Z0-9._-]+$/, '用户名仅支持字母、数字、点、下划线和短横线'),
  name: z.string().trim().min(1, '请输入用户姓名').max(80),
  password: z.string().min(8, '初始密码长度至少为 8 位').max(128),
  role: z.enum(['super_admin', 'ops', 'agent']).default('agent'),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(['super_admin', 'ops', 'agent']).optional(),
  status: z.enum(['active', 'disabled']).optional(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, '新密码长度至少为 8 位').max(128),
});

const ROLE_LABELS: Record<string, string> = {
  super_admin: '超级管理员',
  ops: '运营管理员',
  agent: '普通用户',
};

@ApiTags('users')
@Controller('v1/users')
export class UsersController {
  constructor(
    private readonly db: DatabaseService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  private async countActiveSuperAdmins(excludeUserId?: string): Promise<number> {
    const params: unknown[] = [DEFAULT_TENANT_ID];
    let sql = `SELECT COUNT(*)::int AS cnt FROM admin_users WHERE tenant_id = $1 AND role = 'super_admin' AND status = 'active'`;
    if (excludeUserId) {
      params.push(excludeUserId);
      sql += ` AND id <> $2`;
    }
    const res = await this.db.pool.query(sql, params);
    return Number(res.rows[0]?.cnt ?? 0);
  }

  @RequireScopes('read')
  @Get()
  async listUsers(@Req() req: AuthenticatedRequest) {
    const isAdmin = req.actor?.scopes?.includes('auth:admin');

    const [usersRes, statsRes, logSummaryRes] = await Promise.all([
      this.db.pool.query(
        `SELECT id, username, name, role, status, last_login_at, created_at, updated_at
         FROM admin_users
         WHERE tenant_id = $1
         ORDER BY
           CASE role WHEN 'super_admin' THEN 0 WHEN 'ops' THEN 1 ELSE 2 END,
           created_at ASC`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        `SELECT
           actor_id,
           COUNT(*) FILTER (WHERE action = 'auth.login')::int AS login_count,
           COUNT(*) FILTER (WHERE action = 'auth.login_failed')::int AS failed_login_count,
           COUNT(*) FILTER (WHERE action NOT LIKE 'auth.%')::int AS operation_count,
           MAX(created_at) AS last_active_at,
           (ARRAY_AGG(ip ORDER BY created_at DESC) FILTER (WHERE action = 'auth.login' AND ip IS NOT NULL))[1] AS last_login_ip
         FROM audit_logs
         WHERE tenant_id = $1 AND actor_id IS NOT NULL
         GROUP BY actor_id`,
        [DEFAULT_TENANT_ID],
      ),
      this.db.pool.query(
        isAdmin
          ? `SELECT
               COUNT(*)::int AS total_logs,
               COUNT(*) FILTER (WHERE action LIKE 'auth.%')::int AS login_logs,
               COUNT(*) FILTER (WHERE action NOT LIKE 'auth.%')::int AS op_logs
             FROM audit_logs
             WHERE tenant_id = $1`
          : `SELECT
               COUNT(*)::int AS total_logs,
               COUNT(*) FILTER (WHERE action LIKE 'auth.%')::int AS login_logs,
               COUNT(*) FILTER (WHERE action NOT LIKE 'auth.%')::int AS op_logs
             FROM audit_logs
             WHERE tenant_id = $1 AND actor_id = $2`,
        isAdmin ? [DEFAULT_TENANT_ID] : [DEFAULT_TENANT_ID, req.actor?.actorId || ''],
      ),
    ]);

    const statMap = new Map(
      statsRes.rows.map((r) => [
        String(r.actor_id),
        {
          loginCount: Number(r.login_count ?? 0),
          failedLoginCount: Number(r.failed_login_count ?? 0),
          operationCount: Number(r.operation_count ?? 0),
          lastActiveAt: r.last_active_at || null,
          lastLoginIp: r.last_login_ip || null,
        },
      ]),
    );

    const allItems = usersRes.rows.map((u) => {
      const id = String(u.id);
      const st = statMap.get(id) || {
        loginCount: 0,
        failedLoginCount: 0,
        operationCount: 0,
        lastActiveAt: null,
        lastLoginIp: null,
      };
      return {
        id,
        username: String(u.username || ''),
        name: String(u.name),
        role: String(u.role) as 'super_admin' | 'ops' | 'agent',
        roleLabel: ROLE_LABELS[String(u.role)] || String(u.role),
        status: String(u.status) as 'active' | 'disabled',
        scopes: roleToScopes(String(u.role)),
        isCurrentUser: req.actor?.actorId === id,
        lastLoginAt: u.last_login_at || null,
        lastLoginIp: st.lastLoginIp,
        lastActiveAt: st.lastActiveAt || u.last_login_at || null,
        loginCount: st.loginCount,
        failedLoginCount: st.failedLoginCount,
        operationCount: st.operationCount,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
      };
    });

    // Non-super_admin users see only their own record & own audit metrics cleanly
    const visibleItems = isAdmin
      ? allItems
      : allItems.filter((u) => u.id === req.actor?.actorId);

    const logSum = logSummaryRes.rows[0] || {};
    return {
      canManageUsers: Boolean(isAdmin),
      summary: {
        totalUsers: visibleItems.length,
        activeUsers: visibleItems.filter((u) => u.status === 'active').length,
        adminUsers: visibleItems.filter((u) => u.role === 'super_admin' || u.role === 'ops').length,
        regularUsers: visibleItems.filter((u) => u.role === 'agent').length,
        totalLogs: Number(logSum.total_logs ?? 0),
        loginLogs: Number(logSum.login_logs ?? 0),
        operationLogs: Number(logSum.op_logs ?? 0),
      },
      items: visibleItems,
    };
  }

  @RequireScopes('auth:admin')
  @Post()
  async createUser(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || '用户信息格式不正确';
      throw new BadRequestException(firstErr);
    }
    const d = parsed.data;
    const username = d.username.toLowerCase();

    const dup = await this.db.pool.query(
      `SELECT id FROM admin_users WHERE LOWER(username) = $1`,
      [username],
    );
    if (dup.rows[0]) {
      throw new BadRequestException('该用户名已被占用，请更换其他用户名');
    }

    const res = await this.db.pool.query(
      `INSERT INTO admin_users (tenant_id, username, email, name, password_hash, role, status)
       VALUES ($1, $2, NULL, $3, $4, $5, 'active')
       RETURNING id, username, name, role, status, last_login_at, created_at, updated_at`,
      [DEFAULT_TENANT_ID, username, d.name, this.crypto.hashPassword(d.password), d.role],
    );

    const created = res.rows[0];
    await this.audit.log({
      actor: req.actor,
      action: 'users.create',
      resourceType: 'admin_user',
      resourceId: String(created.id),
      summary: `新增用户「${created.name}」(${created.username})，角色：${ROLE_LABELS[d.role] || d.role}`,
      meta: { username: created.username, role: created.role },
    });

    return {
      item: {
        id: created.id,
        username: created.username,
        name: created.name,
        role: created.role,
        roleLabel: ROLE_LABELS[String(created.role)] || created.role,
        status: created.status,
        createdAt: created.created_at,
      },
    };
  }

  @RequireScopes('auth:admin')
  @Patch(':id')
  async updateUser(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) throw new BadRequestException('无效的用户 ID');
    const parsed = updateUserSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const d = parsed.data;

    const curRes = await this.db.pool.query(
      `SELECT id, username, name, role, status FROM admin_users WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const cur = curRes.rows[0];
    if (!cur) throw new NotFoundException('用户不存在');

    if (id === req.actor?.actorId && d.status === 'disabled') {
      throw new BadRequestException('不能停用当前正在登录的管理员账号');
    }

    const nextRole = d.role ?? cur.role;
    const nextStatus = d.status ?? cur.status;
    if (cur.role === 'super_admin' && (nextRole !== 'super_admin' || nextStatus !== 'active')) {
      const remaining = await this.countActiveSuperAdmins(id);
      if (remaining === 0) {
        throw new BadRequestException('系统必须至少保留一名启用状态的超级管理员');
      }
    }

    const upd = await this.db.pool.query(
      `UPDATE admin_users
       SET name = $1, role = $2, status = $3, updated_at = NOW()
       WHERE id = $4 AND tenant_id = $5
       RETURNING id, username, name, role, status, last_login_at, created_at, updated_at`,
      [d.name ?? cur.name, nextRole, nextStatus, id, DEFAULT_TENANT_ID],
    );

    const updated = upd.rows[0];
    await this.audit.log({
      actor: req.actor,
      action: 'users.update',
      resourceType: 'admin_user',
      resourceId: id,
      summary: `更新用户「${updated.name}」(${updated.username})：角色=${ROLE_LABELS[String(updated.role)] || updated.role}，状态=${updated.status === 'active' ? '启用' : '停用'}`,
      meta: { prevRole: cur.role, nextRole: updated.role, prevStatus: cur.status, nextStatus: updated.status },
    });

    return { item: updated };
  }

  @RequireScopes('auth:admin')
  @Post(':id/reset-password')
  async resetPassword(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!UUID_RE.test(id)) throw new BadRequestException('无效的用户 ID');
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || '新密码格式不正确';
      throw new BadRequestException(firstErr);
    }

    const curRes = await this.db.pool.query(
      `SELECT id, username, name FROM admin_users WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const cur = curRes.rows[0];
    if (!cur) throw new NotFoundException('用户不存在');

    await this.db.pool.query(
      `UPDATE admin_users
       SET password_hash = $1, password_updated_at = NOW(), updated_at = NOW()
       WHERE id = $2`,
      [this.crypto.hashPassword(parsed.data.newPassword), id],
    );

    await this.audit.log({
      actor: req.actor,
      action: 'users.reset_password',
      resourceType: 'admin_user',
      resourceId: id,
      summary: `管理员重置了用户「${cur.name}」(${cur.username}) 的登录密码（已强制其旧会话下线）`,
    });

    return { ok: true, id };
  }

  @RequireScopes('auth:admin')
  @Delete(':id')
  async deleteUser(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    if (!UUID_RE.test(id)) throw new BadRequestException('无效的用户 ID');
    if (id === req.actor?.actorId) {
      throw new BadRequestException('不能删除当前正在登录的账号');
    }

    const curRes = await this.db.pool.query(
      `SELECT id, username, name, role FROM admin_users WHERE id = $1 AND tenant_id = $2`,
      [id, DEFAULT_TENANT_ID],
    );
    const cur = curRes.rows[0];
    if (!cur) throw new NotFoundException('用户不存在');

    if (cur.role === 'super_admin') {
      const remaining = await this.countActiveSuperAdmins(id);
      if (remaining === 0) {
        throw new BadRequestException('不能删除系统最后一名超级管理员');
      }
    }

    await this.db.pool.query(`DELETE FROM admin_users WHERE id = $1 AND tenant_id = $2`, [
      id,
      DEFAULT_TENANT_ID,
    ]);

    await this.audit.log({
      actor: req.actor,
      action: 'users.delete',
      resourceType: 'admin_user',
      resourceId: id,
      summary: `删除用户账号「${cur.name}」(${cur.username})（历史登录与操作日志已保留）`,
    });

    return { deleted: true, id };
  }

  @RequireScopes('read')
  @Get(':id/logs')
  async getUserLogs(
    @Param('id') id: string,
    @Query('category') category = 'all',
    @Query('q') q?: string,
    @Query('limit') limitStr = '100',
    @Req() req?: AuthenticatedRequest,
  ) {
    const isAdmin = req?.actor?.scopes?.includes('auth:admin');
    if (!isAdmin && req?.actor?.actorId !== id) {
      throw new ForbiddenException('仅超级管理员可查看其他用户的操作与登录日志');
    }

    const limit = Math.min(200, Math.max(1, Number(limitStr) || 100));
    const params: unknown[] = [DEFAULT_TENANT_ID, id];
    const where: string[] = ['tenant_id = $1', 'actor_id = $2'];

    if (category === 'login') {
      where.push(`action LIKE 'auth.%'`);
    } else if (category === 'operation') {
      where.push(`action NOT LIKE 'auth.%'`);
    }
    if (q && q.trim()) {
      params.push(`%${q.trim()}%`);
      where.push(
        `(summary ILIKE $${params.length} OR action ILIKE $${params.length} OR COALESCE(ip, '') ILIKE $${params.length})`,
      );
    }
    params.push(limit);

    const res = await this.db.pool.query(
      `SELECT id, actor_type, actor_id, actor_label, action, resource_type, resource_id, summary, meta_json, ip, created_at
       FROM audit_logs
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT $${params.length}`,
      params,
    );

    return {
      items: res.rows.map((r) => ({
        id: r.id,
        actorType: r.actor_type,
        actorId: r.actor_id,
        actorLabel: r.actor_label,
        action: r.action,
        category: String(r.action || '').startsWith('auth.') ? 'login' : 'operation',
        resourceType: r.resource_type,
        resourceId: r.resource_id,
        summary: r.summary,
        meta: r.meta_json || {},
        ip: r.ip,
        createdAt: r.created_at,
      })),
    };
  }
}
