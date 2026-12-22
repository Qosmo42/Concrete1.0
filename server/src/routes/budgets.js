import { Router } from 'express';
import { HttpError, validate } from '../middleware/error.js';
import { budgetSchema, categorySchema, idParam, monthQuerySchema } from '../schemas.js';
import { monthRange, toMonthStr } from '../db/helpers.js';

export function budgetsRouter(db) {
  const r = Router();

  /** 返回指定月份每个预算的限额与实际支出 */
  r.get('/', validate(monthQuerySchema, 'query'), (req, res) => {
    const month = req.valid.query.month || toMonthStr(new Date());
    const { from, to } = monthRange(month);
    const items = db
      .prepare(
        `SELECT b.id, b.month, b.category, b.limit_cents,
                COALESCE((SELECT SUM(t.amount_cents) FROM transactions t
                          WHERE t.user_id = b.user_id AND t.type = 'expense'
                            AND t.category = b.category AND t.occurred_at BETWEEN ? AND ?), 0) AS spent_cents
         FROM budgets b WHERE b.user_id = ? AND b.month = ?
         ORDER BY b.limit_cents DESC`,
      )
      .all(from, to, req.userId, month);
    res.json({ month, items });
  });

  r.put('/', validate(budgetSchema), (req, res) => {
    const b = req.valid.body;
    db.prepare(
      `INSERT INTO budgets (user_id, month, category, limit_cents) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, month, category) DO UPDATE SET limit_cents = excluded.limit_cents`,
    ).run(req.userId, b.month, b.category, b.limit_cents);
    const item = db
      .prepare('SELECT * FROM budgets WHERE user_id = ? AND month = ? AND category = ?')
      .get(req.userId, b.month, b.category);
    res.json({ item });
  });

  r.delete('/:id', validate(idParam, 'params'), (req, res, next) => {
    const { changes } = db
      .prepare('DELETE FROM budgets WHERE id = ? AND user_id = ?')
      .run(req.valid.params.id, req.userId);
    if (!changes) return next(new HttpError(404, 'NOT_FOUND', '预算不存在'));
    res.status(204).end();
  });

  return r;
}

export function categoriesRouter(db) {
  const r = Router();

  r.get('/', (req, res) => {
    const items = db
      .prepare('SELECT id, type, name, color FROM categories WHERE user_id = ? ORDER BY type, id')
      .all(req.userId);
    res.json({ items });
  });

  r.post('/', validate(categorySchema), (req, res, next) => {
    const c = req.valid.body;
    const exists = db
      .prepare('SELECT id FROM categories WHERE user_id = ? AND type = ? AND name = ?')
      .get(req.userId, c.type, c.name);
    if (exists) return next(new HttpError(409, 'CATEGORY_EXISTS', '分类已存在'));
    const { lastInsertRowid } = db
      .prepare('INSERT INTO categories (user_id, type, name, color) VALUES (?, ?, ?, ?)')
      .run(req.userId, c.type, c.name, c.color);
    res.status(201).json({ item: { id: Number(lastInsertRowid), ...c } });
  });

  r.delete('/:id', validate(idParam, 'params'), (req, res, next) => {
    const { changes } = db
      .prepare('DELETE FROM categories WHERE id = ? AND user_id = ?')
      .run(req.valid.params.id, req.userId);
    if (!changes) return next(new HttpError(404, 'NOT_FOUND', '分类不存在'));
    res.status(204).end();
  });

  return r;
}

/** 全量数据导出（JSON） */
export function exportRouter(db) {
  const r = Router();
  r.get('/', (req, res) => {
    const user = db.prepare('SELECT id, username, nickname, created_at FROM users WHERE id = ?').get(req.userId);
    const data = {
      exported_at: new Date().toISOString(),
      user,
      transactions: db
        .prepare('SELECT type, amount_cents, category, note, occurred_at FROM transactions WHERE user_id = ? ORDER BY occurred_at')
        .all(req.userId),
      budgets: db.prepare('SELECT month, category, limit_cents FROM budgets WHERE user_id = ?').all(req.userId),
      categories: db.prepare('SELECT type, name, color FROM categories WHERE user_id = ?').all(req.userId),
    };
    res.json(data);
  });
  return r;
}
