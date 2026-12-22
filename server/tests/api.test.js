import { describe, it, expect, beforeAll } from 'vitest';
import { setup, register, auth } from './helpers.js';
import { DEMO_PASSWORD, DEMO_USERNAME } from '../src/db/seed.js';

describe('业务接口闭环', () => {
  const { api } = setup();
  let token;
  let demoToken;

  beforeAll(async () => {
    ({ token } = await register(api, 'alice'));
    const res = await api.post('/api/auth/login').send({ username: DEMO_USERNAME, password: DEMO_PASSWORD });
    demoToken = res.body.token;
  });

  it('健康检查', async () => {
    const res = await api.get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('启动时自动预置演示账号与 6 个月流水', async () => {
    expect(demoToken).toBeTruthy();
    const res = await api.get('/api/transactions?pageSize=1').set(auth(demoToken));
    expect(res.body.total).toBeGreaterThan(120);
    const summary = await api.get('/api/analytics/summary').set(auth(demoToken));
    expect(summary.body.trend).toHaveLength(6);
    expect(summary.body.recent).toHaveLength(5);
  });

  it('注册重复用户名返回 409', async () => {
    const res = await api.post('/api/auth/register').send({ username: 'alice', password: 'whatever1' });
    expect(res.status).toBe(409);
  });

  it('/me 返回当前用户且不泄露密码哈希', async () => {
    const res = await api.get('/api/auth/me').set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('alice');
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it('新用户自动获得默认分类', async () => {
    const res = await api.get('/api/categories').set(auth(token));
    expect(res.body.items.length).toBeGreaterThanOrEqual(10);
  });

  it('流水 CRUD + 金额以分为单位精确存储', async () => {
    const created = await api
      .post('/api/transactions')
      .set(auth(token))
      .send({ type: 'expense', amount_cents: 1990, category: '餐饮', note: '午饭', occurred_at: '2026-12-01' });
    expect(created.status).toBe(201);
    const id = created.body.item.id;

    await api
      .post('/api/transactions')
      .set(auth(token))
      .send({ type: 'expense', amount_cents: 10, category: '餐饮', note: '找零', occurred_at: '2026-12-02' });

    const list = await api.get('/api/transactions?category=餐饮').set(auth(token));
    expect(list.body.total).toBe(2);
    expect(list.body.sum.expense).toBe(2000); // 19.90 + 0.10 = 20.00，无浮点误差

    const updated = await api
      .put(`/api/transactions/${id}`)
      .set(auth(token))
      .send({ type: 'income', amount_cents: 500000, category: '工资', note: '工资', occurred_at: '2026-12-10' });
    expect(updated.status).toBe(200);
    expect(updated.body.item.type).toBe('income');

    const del = await api.delete(`/api/transactions/${id}`).set(auth(token));
    expect(del.status).toBe(204);
    const again = await api.delete(`/api/transactions/${id}`).set(auth(token));
    expect(again.status).toBe(404);
  });

  it('多条件筛选与关键词搜索（含通配符转义）', async () => {
    await api
      .post('/api/transactions')
      .set(auth(token))
      .send({ type: 'expense', amount_cents: 100, category: '学习', note: '100%_纯棉', occurred_at: '2026-11-15' });
    const hit = await api.get('/api/transactions').query({ q: '%_', from: '2026-11-01', to: '2026-11-30' }).set(auth(token));
    expect(hit.body.total).toBe(1);
    const miss = await api.get('/api/transactions').query({ q: '%_', type: 'income' }).set(auth(token));
    expect(miss.body.total).toBe(0);
  });

  it('批量导入使用事务，非法数据整体拒绝', async () => {
    const ok = await api
      .post('/api/transactions/import')
      .set(auth(token))
      .send({
        items: [
          { type: 'expense', amount_cents: 300, category: '交通', note: '地铁', occurred_at: '2026-12-03' },
          { type: 'income', amount_cents: 80000, category: '兼职', note: '', occurred_at: '2026-12-04' },
        ],
      });
    expect(ok.status).toBe(201);
    expect(ok.body.imported).toBe(2);
    const bad = await api
      .post('/api/transactions/import')
      .set(auth(token))
      .send({ items: [{ type: 'expense', amount_cents: -1, category: 'x', occurred_at: '2026-12-03' }] });
    expect(bad.status).toBe(400);
  });

  it('参数校验：金额必须为正整数', async () => {
    const res = await api
      .post('/api/transactions')
      .set(auth(token))
      .send({ type: 'expense', amount_cents: 12.5, category: '餐饮', occurred_at: '2026-12-01' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('预算设置、upsert 与已花费统计', async () => {
    await api.put('/api/budgets').set(auth(token)).send({ month: '2026-12', category: '交通', limit_cents: 1000 });
    const up = await api.put('/api/budgets').set(auth(token)).send({ month: '2026-12', category: '交通', limit_cents: 2000 });
    expect(up.body.item.limit_cents).toBe(2000);
    const res = await api.get('/api/budgets?month=2026-12').set(auth(token));
    const t = res.body.items.find((b) => b.category === '交通');
    expect(t.spent_cents).toBe(300);
  });

  it('统计报表：周/月/年维度', async () => {
    for (const period of ['week', 'month', 'year']) {
      const res = await api.get(`/api/analytics/report?period=${period}`).set(auth(demoToken));
      expect(res.status).toBe(200);
      expect(res.body.top5.length).toBeLessThanOrEqual(5);
      expect(res.body.days).toBeGreaterThan(0);
    }
  });

  it('分类管理与全量导出', async () => {
    const c = await api.post('/api/categories').set(auth(token)).send({ type: 'expense', name: '宠物', color: '#123456' });
    expect(c.status).toBe(201);
    const dup = await api.post('/api/categories').set(auth(token)).send({ type: 'expense', name: '宠物' });
    expect(dup.status).toBe(409);
    const exp = await api.get('/api/export').set(auth(token));
    expect(exp.body.user.username).toBe('alice');
    expect(Array.isArray(exp.body.transactions)).toBe(true);
  });

  it('演示账号禁止修改密码', async () => {
    const res = await api
      .put('/api/auth/password')
      .set(auth(demoToken))
      .send({ oldPassword: DEMO_PASSWORD, newPassword: 'hacked123' });
    expect(res.status).toBe(403);
  });
});
