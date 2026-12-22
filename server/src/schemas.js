import { z } from 'zod';

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD');
const monthStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, '月份格式应为 YYYY-MM');
// 金额统一用整数“分”存储，上限 1 亿元
const cents = z.number().int('金额必须是整数（分）').positive('金额必须大于 0').max(10_000_000_000);
const name = z.string().trim().min(1, '不能为空').max(20, '最多 20 个字符');

export const credentialsSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, '用户名至少 3 位')
    .max(20, '用户名最多 20 位')
    .regex(/^[a-zA-Z0-9_]+$/, '用户名仅允许字母、数字和下划线'),
  password: z.string().min(6, '密码至少 6 位').max(64, '密码最多 64 位'),
});

export const registerSchema = credentialsSchema.extend({
  nickname: z.string().trim().max(20).optional(),
});

export const changePasswordSchema = z.object({
  oldPassword: z.string().min(1).max(64),
  newPassword: z.string().min(6, '新密码至少 6 位').max(64),
});

export const transactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount_cents: cents,
  category: name,
  note: z.string().trim().max(200, '备注最多 200 个字符').default(''),
  occurred_at: dateStr,
});

export const importSchema = z.object({
  items: z.array(transactionSchema).min(1).max(10000),
});

export const txQuerySchema = z.object({
  from: dateStr.optional(),
  to: dateStr.optional(),
  type: z.enum(['income', 'expense']).optional(),
  category: z.string().max(20).optional(),
  q: z.string().max(50).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(10000).default(20),
});

export const budgetSchema = z.object({
  month: monthStr,
  category: name,
  limit_cents: z.number().int().min(0).max(10_000_000_000),
});

export const monthQuerySchema = z.object({ month: monthStr.optional() });

export const reportQuerySchema = z.object({
  period: z.enum(['week', 'month', 'year']).default('month'),
  anchor: dateStr.optional(),
});

export const categorySchema = z.object({
  type: z.enum(['income', 'expense']),
  name,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, '颜色格式应为 #RRGGBB').default('#4F46E5'),
});

export const idParam = z.object({ id: z.coerce.number().int().positive() });
