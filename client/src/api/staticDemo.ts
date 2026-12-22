import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import type { Budget, Category, Period, Transaction, TxType, User } from '@/types';
import { currentMonth, monthRange, shiftMonth, toDateStr } from '@/utils/date';

const STORAGE_KEY = 'finflow-pages-db-v1';

interface StoredUser extends User {
  password: string;
}

interface DemoDB {
  nextId: number;
  users: StoredUser[];
  transactions: (Transaction & { user_id: number })[];
  budgets: (Omit<Budget, 'spent_cents'> & { user_id: number })[];
  categories: (Category & { user_id: number })[];
}

const DEFAULT_CATS: Record<TxType, [string, string][]> = {
  expense: [
    ['餐饮', '#F97316'],
    ['交通', '#0EA5E9'],
    ['购物', '#EC4899'],
    ['居住', '#8B5CF6'],
    ['娱乐', '#F43F5E'],
    ['医疗', '#14B8A6'],
    ['学习', '#6366F1'],
    ['通讯', '#64748B'],
  ],
  income: [
    ['工资', '#10B981'],
    ['奖学金', '#22C55E'],
    ['兼职', '#84CC16'],
    ['理财', '#06B6D4'],
    ['其他收入', '#A3A3A3'],
  ],
};

function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOTES: Record<string, string[]> = {
  餐饮: ['食堂午餐', '黄焖鸡米饭', '奶茶', '和同门聚餐', '早餐包子豆浆', '外卖麻辣烫', '超市水果', '咖啡', '火锅 AA'],
  交通: ['地铁', '公交卡充值', '打车回校', '共享单车月卡', '高铁票'],
  购物: ['机械键盘', '冬季外套', '日用品', '运动鞋', '台灯', '书包', '洗护用品'],
  居住: ['房租', '水电费'],
  娱乐: ['电影票', '游戏点卡', '演唱会门票', 'KTV', '视频会员'],
  医疗: ['校医院挂号', '感冒药', '体检'],
  学习: ['专业书籍', '论文打印', '在线课程', '云服务器续费'],
  通讯: ['手机话费'],
};

function seedInitialDB(): DemoDB {
  const rng = createRng(20261220);
  const rand = (min: number, max: number) => Math.round(min + rng() * (max - min));
  const pick = <T,>(arr: T[]) => arr[Math.floor(rng() * arr.length)];

  let nextId = 1;
  const uid = nextId++;
  const db: DemoDB = {
    nextId,
    users: [
      {
        id: uid,
        username: 'demo',
        password: 'demo123456',
        nickname: '演示用户',
        created_at: new Date().toISOString(),
      },
    ],
    transactions: [],
    budgets: [],
    categories: [],
  };

  for (const type of ['expense', 'income'] as const) {
    for (const [name, color] of DEFAULT_CATS[type]) {
      db.categories.push({ id: db.nextId++, user_id: uid, type, name, color });
    }
  }

  const add = (type: TxType, yuan: number, category: string, note: string, date: Date) => {
    db.transactions.push({
      id: db.nextId++,
      user_id: uid,
      type,
      amount_cents: Math.round(yuan * 100),
      category,
      note,
      occurred_at: toDateStr(date),
    });
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let back = 5; back >= 0; back--) {
    const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const maxDay = back === 0 ? today.getDate() : lastDay;
    const day = (d: number) => new Date(first.getFullYear(), first.getMonth(), Math.min(d, maxDay));
    const randDay = () => day(rand(1, maxDay));

    if (maxDay >= 10) add('income', 3000, '工资', '助研津贴', day(10));
    add('expense', 1500, '居住', '房租', day(1));
    add('expense', 59, '通讯', '手机话费', day(Math.min(5, maxDay)));
    if (maxDay >= 15) add('expense', rand(80, 160), '居住', '水电费', day(15));
    if (first.getMonth() === 9) add('income', 8000, '奖学金', '学业奖学金', day(Math.min(20, maxDay)));
    if (rng() > 0.35) add('income', rand(600, 1500), '兼职', pick(['家教', '项目外包', '助教']), randDay());
    if (rng() > 0.5) add('income', rand(20, 120) + rng(), '理财', '余额宝收益', randDay());

    const meals = Math.round((maxDay / 30) * rand(16, 20));
    for (let i = 0; i < meals; i++) add('expense', rand(12, 68) + rand(0, 9) / 10, '餐饮', pick(NOTES.餐饮), randDay());
    for (let i = 0; i < Math.round((maxDay / 30) * 6); i++) add('expense', rand(3, 45), '交通', pick(NOTES.交通), randDay());
    for (let i = 0; i < rand(2, 4); i++) add('expense', rand(40, 420), '购物', pick(NOTES.购物), randDay());
    for (let i = 0; i < rand(1, 3); i++) add('expense', rand(30, 180), '娱乐', pick(NOTES.娱乐), randDay());
    for (let i = 0; i < rand(1, 2); i++) add('expense', rand(25, 200), '学习', pick(NOTES.学习), randDay());
    if (rng() > 0.6) add('expense', rand(15, 260), '医疗', pick(NOTES.医疗), randDay());
  }

  const budgetInit: Record<string, number> = { 餐饮: 1200, 交通: 220, 购物: 600, 居住: 1700, 娱乐: 260, 学习: 300, 通讯: 100 };
  for (const back of [1, 0]) {
    const m = toDateStr(new Date(today.getFullYear(), today.getMonth() - back, 1)).slice(0, 7);
    for (const [category, yuan] of Object.entries(budgetInit)) {
      db.budgets.push({ id: db.nextId++, user_id: uid, month: m, category, limit_cents: yuan * 100 });
    }
  }
  return db;
}

function loadDB(): DemoDB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DemoDB;
  } catch {
    /* ignore */
  }
  const db = seedInitialDB();
  saveDB(db);
  return db;
}

function saveDB(db: DemoDB) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    /* ignore */
  }
}

const publicUser = (u: StoredUser): User => ({
  id: u.id,
  username: u.username,
  nickname: u.nickname,
  created_at: u.created_at,
});

function makeRes(config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse {
  return { data, status, statusText: String(status), headers: {}, config };
}

function fail(config: InternalAxiosRequestConfig, status: number, code: string, message: string): never {
  const err = Object.assign(new Error(message), {
    isAxiosError: true,
    config,
    response: makeRes(config, status, { error: { code, message } }),
  });
  throw err;
}

function sumRange(txs: Transaction[], from: string, to: string) {
  let income = 0;
  let expense = 0;
  let count = 0;
  for (const t of txs) {
    if (t.occurred_at >= from && t.occurred_at <= to) {
      count++;
      if (t.type === 'income') income += t.amount_cents;
      else expense += t.amount_cents;
    }
  }
  return { income, expense, count };
}

function groupByCategory(txs: Transaction[], from: string, to: string) {
  const map = new Map<string, { amount_cents: number; count: number }>();
  for (const t of txs) {
    if (t.type === 'expense' && t.occurred_at >= from && t.occurred_at <= to) {
      const cur = map.get(t.category) || { amount_cents: 0, count: 0 };
      cur.amount_cents += t.amount_cents;
      cur.count++;
      map.set(t.category, cur);
    }
  }
  return [...map.entries()]
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.amount_cents - a.amount_cents);
}

/**
 * GitHub Pages 静态演示适配器（仅 VITE_STATIC_DEMO=true 构建时启用）：
 * 在纯静态托管环境下通过 localStorage 模拟后端全部 8 组接口，保证完整功能闭环与数据持久。
 */
export const staticDemoAdapter: AxiosAdapter = async (config) => {
  const db = loadDB();
  const method = (config.method || 'get').toUpperCase();
  const rawUrl = config.url || '';
  const [pathname, qs] = rawUrl.split('?');
  const params: Record<string, string> = {};
  if (qs) new URLSearchParams(qs).forEach((v, k) => (params[k] = v));
  if (config.params) {
    for (const [k, v] of Object.entries(config.params as Record<string, unknown>)) {
      if (v !== undefined && v !== null && v !== '') params[k] = String(v);
    }
  }
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data || {};

  // 认证路由
  if (pathname === '/auth/login' && method === 'POST') {
    const u = db.users.find((x) => x.username === body.username && x.password === body.password);
    if (!u) fail(config, 401, 'INVALID_CREDENTIALS', '用户名或密码错误');
    return makeRes(config, 200, { token: `pages-demo-token:${u.id}`, user: publicUser(u) });
  }
  if (pathname === '/auth/register' && method === 'POST') {
    if (db.users.some((x) => x.username === body.username)) fail(config, 409, 'USERNAME_TAKEN', '用户名已被占用');
    const u: StoredUser = {
      id: db.nextId++,
      username: body.username,
      password: body.password,
      nickname: body.nickname || body.username,
      created_at: new Date().toISOString(),
    };
    db.users.push(u);
    for (const type of ['expense', 'income'] as const) {
      for (const [name, color] of DEFAULT_CATS[type]) {
        db.categories.push({ id: db.nextId++, user_id: u.id, type, name, color });
      }
    }
    saveDB(db);
    return makeRes(config, 201, { token: `pages-demo-token:${u.id}`, user: publicUser(u) });
  }

  // 解析用户身份
  const authHeader = String((config.headers as Record<string, unknown>)?.Authorization || '');
  const mTok = authHeader.match(/^Bearer pages-demo-token:(\d+)$/);
  const userId = mTok ? Number(mTok[1]) : 0;
  const user = db.users.find((u) => u.id === userId);
  if (!user) fail(config, 401, 'UNAUTHORIZED', '请先登录');

  if (pathname === '/auth/me' && method === 'GET') {
    return makeRes(config, 200, { user: publicUser(user) });
  }
  if (pathname === '/auth/password' && method === 'PUT') {
    if (user.username === 'demo') fail(config, 403, 'DEMO_READONLY', '演示账号不允许修改密码');
    if (user.password !== body.oldPassword) fail(config, 400, 'WRONG_PASSWORD', '原密码不正确');
    user.password = body.newPassword;
    saveDB(db);
    return makeRes(config, 200, { ok: true });
  }

  const userTxs = db.transactions.filter((t) => t.user_id === userId);

  // 流水路由
  if (pathname === '/transactions' && method === 'GET') {
    const kw = (params.q || '').toLowerCase();
    const filtered = userTxs
      .filter((t) => {
        if (params.from && t.occurred_at < params.from) return false;
        if (params.to && t.occurred_at > params.to) return false;
        if (params.type && t.type !== params.type) return false;
        if (params.category && t.category !== params.category) return false;
        if (kw && !t.note.toLowerCase().includes(kw) && !t.category.toLowerCase().includes(kw)) return false;
        return true;
      })
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id - a.id);

    const page = Math.max(1, Number(params.page) || 1);
    const pageSize = Math.max(1, Number(params.pageSize) || 20);
    const income = filtered.filter((t) => t.type === 'income').reduce((a, b) => a + b.amount_cents, 0);
    const expense = filtered.filter((t) => t.type === 'expense').reduce((a, b) => a + b.amount_cents, 0);
    return makeRes(config, 200, {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      total: filtered.length,
      page,
      pageSize,
      sum: { income, expense },
    });
  }
  if (pathname === '/transactions' && method === 'POST') {
    const item = { id: db.nextId++, user_id: userId, ...body, note: body.note || '' };
    db.transactions.push(item);
    saveDB(db);
    return makeRes(config, 201, { item });
  }
  if (pathname === '/transactions/import' && method === 'POST') {
    const items = (body.items || []) as Transaction[];
    for (const t of items) db.transactions.push({ ...t, id: db.nextId++, user_id: userId });
    saveDB(db);
    return makeRes(config, 201, { imported: items.length });
  }
  const txIdMatch = pathname.match(/^\/transactions\/(\d+)$/);
  if (txIdMatch) {
    const id = Number(txIdMatch[1]);
    const idx = db.transactions.findIndex((t) => t.id === id && t.user_id === userId);
    if (idx < 0) fail(config, 404, 'NOT_FOUND', '流水不存在');
    if (method === 'PUT') {
      db.transactions[idx] = { ...db.transactions[idx], ...body, id, user_id: userId };
      saveDB(db);
      return makeRes(config, 200, { item: db.transactions[idx] });
    }
    if (method === 'DELETE') {
      db.transactions.splice(idx, 1);
      saveDB(db);
      return makeRes(config, 204, null);
    }
  }

  // 预算路由
  if (pathname === '/budgets' && method === 'GET') {
    const month = params.month || currentMonth();
    const { from, to } = monthRange(month);
    const items = db.budgets
      .filter((b) => b.user_id === userId && b.month === month)
      .map((b) => ({
        ...b,
        spent_cents: userTxs
          .filter((t) => t.type === 'expense' && t.category === b.category && t.occurred_at >= from && t.occurred_at <= to)
          .reduce((a, t) => a + t.amount_cents, 0),
      }))
      .sort((a, b) => b.limit_cents - a.limit_cents);
    return makeRes(config, 200, { month, items });
  }
  if (pathname === '/budgets' && method === 'PUT') {
    const ex = db.budgets.find((b) => b.user_id === userId && b.month === body.month && b.category === body.category);
    if (ex) ex.limit_cents = body.limit_cents;
    else db.budgets.push({ id: db.nextId++, user_id: userId, ...body });
    saveDB(db);
    return makeRes(config, 200, { item: ex || db.budgets.at(-1) });
  }
  const bIdMatch = pathname.match(/^\/budgets\/(\d+)$/);
  if (bIdMatch && method === 'DELETE') {
    const id = Number(bIdMatch[1]);
    const idx = db.budgets.findIndex((b) => b.id === id && b.user_id === userId);
    if (idx < 0) fail(config, 404, 'NOT_FOUND', '预算不存在');
    db.budgets.splice(idx, 1);
    saveDB(db);
    return makeRes(config, 204, null);
  }

  // 分类路由
  if (pathname === '/categories' && method === 'GET') {
    return makeRes(config, 200, { items: db.categories.filter((c) => c.user_id === userId) });
  }
  if (pathname === '/categories' && method === 'POST') {
    if (db.categories.some((c) => c.user_id === userId && c.type === body.type && c.name === body.name)) {
      fail(config, 409, 'CATEGORY_EXISTS', '分类已存在');
    }
    const item = { id: db.nextId++, user_id: userId, ...body };
    db.categories.push(item);
    saveDB(db);
    return makeRes(config, 201, { item });
  }
  const cIdMatch = pathname.match(/^\/categories\/(\d+)$/);
  if (cIdMatch && method === 'DELETE') {
    const id = Number(cIdMatch[1]);
    const idx = db.categories.findIndex((c) => c.id === id && c.user_id === userId);
    if (idx < 0) fail(config, 404, 'NOT_FOUND', '分类不存在');
    db.categories.splice(idx, 1);
    saveDB(db);
    return makeRes(config, 204, null);
  }

  // 总览聚合
  if (pathname === '/analytics/summary' && method === 'GET') {
    const month = params.month || currentMonth();
    const cur = monthRange(month);
    const prev = monthRange(shiftMonth(month, -1));
    const trend = [];
    for (let i = 5; i >= 0; i--) {
      const m = shiftMonth(month, -i);
      const r = monthRange(m);
      const s = sumRange(userTxs, r.from, r.to);
      trend.push({ month: m, income: s.income, expense: s.expense });
    }
    const mb = db.budgets.filter((b) => b.user_id === userId && b.month === month);
    const mbCats = new Set(mb.map((b) => b.category));
    const limit_cents = mb.reduce((a, b) => a + b.limit_cents, 0);
    const spent_cents = userTxs
      .filter((t) => t.type === 'expense' && t.occurred_at >= cur.from && t.occurred_at <= cur.to && mbCats.has(t.category))
      .reduce((a, t) => a + t.amount_cents, 0);
    const dailyMap = new Map<string, number>();
    userTxs
      .filter((t) => t.type === 'expense' && t.occurred_at >= cur.from && t.occurred_at <= cur.to)
      .forEach((t) => dailyMap.set(t.occurred_at, (dailyMap.get(t.occurred_at) || 0) + t.amount_cents));
    return makeRes(config, 200, {
      month,
      current: sumRange(userTxs, cur.from, cur.to),
      previous: sumRange(userTxs, prev.from, prev.to),
      trend,
      byCategory: groupByCategory(userTxs, cur.from, cur.to),
      daily: [...dailyMap.entries()].map(([date, amount_cents]) => ({ date, amount_cents })).sort((a, b) => a.date.localeCompare(b.date)),
      budget: { limit_cents, spent_cents },
      recent: [...userTxs].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id - a.id).slice(0, 5),
    });
  }

  // 深度报表
  if (pathname === '/analytics/report' && method === 'GET') {
    const period = (params.period || 'month') as Period;
    const todayStr = toDateStr(new Date());
    const anchor = params.anchor || todayStr;
    const d = new Date(`${anchor}T00:00:00`);
    let range: { from: string; to: string };
    if (period === 'week') {
      const off = (d.getDay() + 6) % 7;
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - off);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      range = { from: toDateStr(start), to: toDateStr(end) };
    } else if (period === 'month') {
      range = monthRange(anchor.slice(0, 7));
    } else {
      range = { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31` };
    }
    const totals = sumRange(userTxs, range.from, range.to);
    const effTo = range.to > todayStr && range.from <= todayStr ? todayStr : range.to;
    const days = Math.max(1, Math.round((new Date(`${effTo}T00:00:00`).getTime() - new Date(`${range.from}T00:00:00`).getTime()) / 86400000) + 1);
    const serMap = new Map<string, { income: number; expense: number }>();
    const wdMap = new Map<number, number>();
    for (const t of userTxs) {
      if (t.occurred_at >= range.from && t.occurred_at <= range.to) {
        const key = period === 'year' ? t.occurred_at.slice(0, 7) : t.occurred_at;
        const cur = serMap.get(key) || { income: 0, expense: 0 };
        cur[t.type] += t.amount_cents;
        serMap.set(key, cur);
        if (t.type === 'expense') {
          const dow = new Date(`${t.occurred_at}T00:00:00`).getDay();
          wdMap.set(dow, (wdMap.get(dow) || 0) + t.amount_cents);
        }
      }
    }
    const year = anchor.slice(0, 4);
    const hmMap = new Map<string, number>();
    for (const t of userTxs) {
      if (t.type === 'expense' && t.occurred_at.startsWith(year)) {
        hmMap.set(t.occurred_at, (hmMap.get(t.occurred_at) || 0) + t.amount_cents);
      }
    }
    const topTransactions = userTxs
      .filter((t) => t.type === 'expense' && t.occurred_at >= range.from && t.occurred_at <= range.to)
      .sort((a, b) => b.amount_cents - a.amount_cents)
      .slice(0, 5);
    return makeRes(config, 200, {
      period,
      range,
      totals,
      days,
      dailyAvgExpense: Math.round(totals.expense / days),
      top5: groupByCategory(userTxs, range.from, range.to).slice(0, 5),
      topTransactions,
      series: [...serMap.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => a.key.localeCompare(b.key)),
      weekday: [...wdMap.entries()].map(([weekday, amount_cents]) => ({ weekday, amount_cents })),
      heatmap: { year: Number(year), data: [...hmMap.entries()].map(([date, amount_cents]) => ({ date, amount_cents })) },
    });
  }

  // 全量导出
  if (pathname === '/export' && method === 'GET') {
    return makeRes(config, 200, {
      exported_at: new Date().toISOString(),
      user: publicUser(user),
      transactions: userTxs,
      budgets: db.budgets.filter((b) => b.user_id === userId),
      categories: db.categories.filter((c) => c.user_id === userId),
    });
  }

  fail(config, 404, 'NOT_FOUND', `接口不存在：${method} ${pathname}`);
};
