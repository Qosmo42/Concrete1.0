import { Router } from 'express';
import { HttpError, validate } from '../middleware/error.js';
import { idParam, importSchema, transactionSchema, txQuerySchema } from '../schemas.js';
import { withTransaction } from '../db/helpers.js';

/** 根据查询条件拼装 WHERE 子句 —— 只拼接占位符，值全部走参数绑定 */
function buildFilter(userId, q) {
  const where = ['user_id = ?'];
  const params = [userId];
  if (q.from) (where.push('occurred_at >= ?'), params.push(q.from));
  if (q.to) (where.push('occurred_at <= ?'), params.push(q.to));
  if (q.type) (where.push('type = ?'), params.push(q.type));
  if (q.category) (where.push('category = ?'), params.push(q.category));
  if (q.q) {
    where.push("(note LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')");
    const like = `%${q.q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    params.push(like, like);
  }
  return { sql: where.join(' AND '), params };
}

export function transactionsRouter(db) {
  const r = Router();

  r.get('/', validate(txQuerySchema, 'query'), (req, res) => {
    const q = req.valid.query;
    const { sql, params } = buildFilter(req.userId, q);
    const stats = db
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN type='income'  THEN amount_cents END), 0) AS income,
                COALESCE(SUM(CASE WHEN type='expense' THEN amount_cents END), 0) AS expense
         FROM transactions WHERE ${sql}`,
      )
      .get(...params);
    const items = db
      .prepare(
        `SELECT id, type, amount_cents, category, note, occurred_at, created_at
         FROM transactions WHERE ${sql}
         ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, q.pageSize, (q.page - 1) * q.pageSize);
    res.json({
      items,
      total: stats.total,
      page: q.page,
      pageSize: q.pageSize,
      sum: { income: stats.income, expense: stats.expense },
    });
  });

  r.post('/', validate(transactionSchema), (req, res) => {
    const t = req.valid.body;
    const { lastInsertRowid } = db
      .prepare(
        'INSERT INTO transactions (user_id, type, amount_cents, category, note, occurred_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(req.userId, t.type, t.amount_cents, t.category, t.note, t.occurred_at);
    const item = db.prepare('SELECT * FROM transactions WHERE id = ?').get(Number(lastInsertRowid));
    res.status(201).json({ item });
  });

  r.post('/import', validate(importSchema), (req, res) => {
    const { items } = req.valid.body;
    const stmt = db.prepare(
      'INSERT INTO transactions (user_id, type, amount_cents, category, note, occurred_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    withTransaction(db, () => {
      for (const t of items) stmt.run(req.userId, t.type, t.amount_cents, t.category, t.note, t.occurred_at);
    });
    res.status(201).json({ imported: items.length });
  });

  r.put('/:id', validate(idParam, 'params'), validate(transactionSchema), (req, res, next) => {
    const t = req.valid.body;
    // 越权防护：更新语句强制附加 user_id 条件
    const { changes } = db
      .prepare(
        `UPDATE transactions SET type = ?, amount_cents = ?, category = ?, note = ?, occurred_at = ?
         WHERE id = ? AND user_id = ?`,
      )
      .run(t.type, t.amount_cents, t.category, t.note, t.occurred_at, req.valid.params.id, req.userId);
    if (!changes) return next(new HttpError(404, 'NOT_FOUND', '流水不存在'));
    const item = db.prepare('SELECT * FROM transactions WHERE id = ?').get(req.valid.params.id);
    res.json({ item });
  });

  r.delete('/:id', validate(idParam, 'params'), (req, res, next) => {
    const { changes } = db
      .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
      .run(req.valid.params.id, req.userId);
    if (!changes) return next(new HttpError(404, 'NOT_FOUND', '流水不存在'));
    res.status(204).end();
  });

  return r;
}
