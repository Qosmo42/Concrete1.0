import { describe, it, expect, beforeAll } from 'vitest';
import jwt from 'jsonwebtoken';
import { setup, register, auth } from './helpers.js';

/**
 * 安全测试专项：对应《安全测试报告》中的验收矩阵
 */
describe('安全测试专项', () => {
  const { api, db } = setup();
  let tokenA;
  let tokenB;
  let txOfB;

  beforeAll(async () => {
    ({ token: tokenA } = await register(api, 'user_a'));
    ({ token: tokenB } = await register(api, 'user_b'));
    const res = await api
      .post('/api/transactions')
      .set(auth(tokenB))
      .send({ type: 'expense', amount_cents: 8800, category: '购物', note: 'B 的私有流水', occurred_at: '2026-12-01' });
    txOfB = res.body.item.id;
  });

  describe('越权访问（IDOR）', () => {
    it('A 无法删除 B 的流水，B 的数据完好', async () => {
      const res = await api.delete(`/api/transactions/${txOfB}`).set(auth(tokenA));
      expect(res.status).toBe(404);
      const row = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txOfB);
      expect(row.note).toBe('B 的私有流水');
    });

    it('A 无法修改 B 的流水', async () => {
      const res = await api
        .put(`/api/transactions/${txOfB}`)
        .set(auth(tokenA))
        .send({ type: 'income', amount_cents: 1, category: '工资', note: 'hacked', occurred_at: '2026-12-01' });
      expect(res.status).toBe(404);
      expect(db.prepare('SELECT note FROM transactions WHERE id = ?').get(txOfB).note).toBe('B 的私有流水');
    });

    it('A 的列表查询中看不到 B 的数据', async () => {
      const res = await api.get('/api/transactions?q=私有').set(auth(tokenA));
      expect(res.body.total).toBe(0);
    });
  });

  describe('JWT 鉴权', () => {
    it('未携带 Token 访问业务接口返回 401', async () => {
      expect((await api.get('/api/transactions')).status).toBe(401);
      expect((await api.get('/api/analytics/summary')).status).toBe(401);
    });

    it('伪造签名的 Token 被拒绝', async () => {
      const forged = jwt.sign({ sub: '1' }, 'attacker-secret');
      const res = await api.get('/api/auth/me').set(auth(forged));
      expect(res.status).toBe(401);
    });

    it('alg=none 的 Token 被拒绝', async () => {
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ sub: '1' })).toString('base64url');
      const res = await api.get('/api/auth/me').set(auth(`${header}.${payload}.`));
      expect(res.status).toBe(401);
    });
  });

  describe('SQL 注入', () => {
    it("登录框输入 ' OR '1'='1 被拦截", async () => {
      const res = await api.post('/api/auth/login').send({ username: "' OR '1'='1", password: "' OR '1'='1" });
      expect([400, 401]).toContain(res.status);
      expect(res.body.token).toBeUndefined();
    });

    it('查询参数中的注入语句被当作普通字符串处理', async () => {
      const res = await api
        .get('/api/transactions')
        .query({ q: "' OR 1=1 --", category: "购物' OR '1'='1" })
        .set(auth(tokenA));
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
      const count = db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n;
      expect(count).toBeGreaterThan(1); // 表未被破坏
    });
  });

  describe('XSS 存储型脚本', () => {
    it('脚本作为纯文本原样存储与返回（由 React 转义渲染），响应头带 CSP', async () => {
      const payload = "<script>alert('xss')</script><img src=x onerror=alert(1)>";
      const created = await api
        .post('/api/transactions')
        .set(auth(tokenA))
        .send({ type: 'expense', amount_cents: 100, category: '餐饮', note: payload, occurred_at: '2026-12-01' });
      expect(created.status).toBe(201);
      expect(created.headers['content-type']).toMatch(/application\/json/);
      expect(created.body.item.note).toBe(payload);
      expect(created.headers['content-security-policy']).toContain("script-src 'self'");
      expect(created.headers['x-content-type-options']).toBe('nosniff');
    });

    it('超长备注被后端 Zod 校验拒绝', async () => {
      const res = await api
        .post('/api/transactions')
        .set(auth(tokenA))
        .send({ type: 'expense', amount_cents: 100, category: '餐饮', note: 'x'.repeat(201), occurred_at: '2026-12-01' });
      expect(res.status).toBe(400);
    });
  });

  describe('CORS 与信息泄露', () => {
    it('白名单之外的 Origin 不返回 ACAO 头', async () => {
      const res = await api.get('/api/health').set('Origin', 'https://evil.example.com');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('白名单 Origin 正常放行', async () => {
      const res = await api.get('/api/health').set('Origin', 'https://finflow.example.com');
      expect(res.headers['access-control-allow-origin']).toBe('https://finflow.example.com');
    });

    it('不暴露 X-Powered-By，密码以 bcrypt 哈希存储', async () => {
      const res = await api.get('/api/health');
      expect(res.headers['x-powered-by']).toBeUndefined();
      const row = db.prepare("SELECT password_hash FROM users WHERE username = 'user_a'").get();
      expect(row.password_hash).toMatch(/^\$2[aby]\$10\$/);
    });
  });
});

describe('防暴力破解限流', () => {
  const { api } = setup();
  it('高频连续登录触发 429 Too Many Requests', async () => {
    const statuses = [];
    for (let i = 0; i < 10; i++) {
      const res = await api.post('/api/auth/login').send({ username: 'demo', password: 'wrong-pass' });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 8).every((s) => s === 401)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});
