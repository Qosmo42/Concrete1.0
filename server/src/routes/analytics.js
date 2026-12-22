import { Router } from 'express';
import { validate } from '../middleware/error.js';
import { monthQuerySchema, reportQuerySchema } from '../schemas.js';
import { monthRange, shiftMonth, toDateStr, toMonthStr } from '../db/helpers.js';

function sumByType(db, userId, from, to) {
  return db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN type='income'  THEN amount_cents END), 0) AS income,
              COALESCE(SUM(CASE WHEN type='expense' THEN amount_cents END), 0) AS expense,
              COUNT(*) AS count
       FROM transactions WHERE user_id = ? AND occurred_at BETWEEN ? AND ?`,
    )
    .get(userId, from, to);
}

function expenseByCategory(db, userId, from, to) {
  return db
    .prepare(
      `SELECT category, SUM(amount_cents) AS amount_cents, COUNT(*) AS count
       FROM transactions WHERE user_id = ? AND type = 'expense' AND occurred_at BETWEEN ? AND ?
       GROUP BY category ORDER BY amount_cents DESC`,
    )
    .all(userId, from, to);
}

/** 计算报表区间：周（周一至周日）/ 月 / 年 */
function periodRange(period, anchor) {
  const d = new Date(`${anchor}T00:00:00`);
  if (period === 'week') {
    const offset = (d.getDay() + 6) % 7;
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    return { from: toDateStr(start), to: toDateStr(end) };
  }
  if (period === 'month') return monthRange(anchor.slice(0, 7));
  return { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31` };
}

const daysBetween = (from, to) =>
  Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000) + 1;

export function analyticsRouter(db) {
  const r = Router();

  /** 总览页聚合数据：一次请求返回看板所需的全部统计 */
  r.get('/summary', validate(monthQuerySchema, 'query'), (req, res) => {
    const uid = req.userId;
    const month = req.valid.query.month || toMonthStr(new Date());
    const cur = monthRange(month);
    const prev = monthRange(shiftMonth(month, -1));

    const trend = [];
    for (let i = 5; i >= 0; i--) {
      const m = shiftMonth(month, -i);
      const { from, to } = monthRange(m);
      const s = sumByType(db, uid, from, to);
      trend.push({ month: m, income: s.income, expense: s.expense });
    }

    const budget = db
      .prepare(
        `SELECT COALESCE(SUM(limit_cents), 0) AS limit_cents FROM budgets WHERE user_id = ? AND month = ?`,
      )
      .get(uid, month);
    const budgetSpent = db
      .prepare(
        `SELECT COALESCE(SUM(t.amount_cents), 0) AS spent FROM transactions t
         WHERE t.user_id = ? AND t.type = 'expense' AND t.occurred_at BETWEEN ? AND ?
           AND t.category IN (SELECT category FROM budgets WHERE user_id = ? AND month = ?)`,
      )
      .get(uid, cur.from, cur.to, uid, month);

    const daily = db
      .prepare(
        `SELECT occurred_at AS date, SUM(amount_cents) AS amount_cents FROM transactions
         WHERE user_id = ? AND type = 'expense' AND occurred_at BETWEEN ? AND ?
         GROUP BY occurred_at ORDER BY occurred_at`,
      )
      .all(uid, cur.from, cur.to);

    res.json({
      month,
      current: sumByType(db, uid, cur.from, cur.to),
      previous: sumByType(db, uid, prev.from, prev.to),
      trend,
      byCategory: expenseByCategory(db, uid, cur.from, cur.to),
      daily,
      budget: { limit_cents: budget.limit_cents, spent_cents: budgetSpent.spent },
      recent: db
        .prepare(
          `SELECT id, type, amount_cents, category, note, occurred_at FROM transactions
           WHERE user_id = ? ORDER BY occurred_at DESC, id DESC LIMIT 5`,
        )
        .all(uid),
    });
  });

  /** 深度统计报表 */
  r.get('/report', validate(reportQuerySchema, 'query'), (req, res) => {
    const uid = req.userId;
    const { period } = req.valid.query;
    const today = toDateStr(new Date());
    const anchor = req.valid.query.anchor || today;
    const { from, to } = periodRange(period, anchor);
    const totals = sumByType(db, uid, from, to);
    // 当前周期只统计已经过去的天数，避免日均被未来日期稀释
    const effectiveTo = to > today && from <= today ? today : to;
    const days = daysBetween(from, effectiveTo);

    const series =
      period === 'year'
        ? db
            .prepare(
              `SELECT substr(occurred_at, 1, 7) AS key,
                      COALESCE(SUM(CASE WHEN type='income'  THEN amount_cents END), 0) AS income,
                      COALESCE(SUM(CASE WHEN type='expense' THEN amount_cents END), 0) AS expense
               FROM transactions WHERE user_id = ? AND occurred_at BETWEEN ? AND ?
               GROUP BY key ORDER BY key`,
            )
            .all(uid, from, to)
        : db
            .prepare(
              `SELECT occurred_at AS key,
                      COALESCE(SUM(CASE WHEN type='income'  THEN amount_cents END), 0) AS income,
                      COALESCE(SUM(CASE WHEN type='expense' THEN amount_cents END), 0) AS expense
               FROM transactions WHERE user_id = ? AND occurred_at BETWEEN ? AND ?
               GROUP BY key ORDER BY key`,
            )
            .all(uid, from, to);

    const year = anchor.slice(0, 4);
    const heatmap = db
      .prepare(
        `SELECT occurred_at AS date, SUM(amount_cents) AS amount_cents FROM transactions
         WHERE user_id = ? AND type = 'expense' AND occurred_at BETWEEN ? AND ?
         GROUP BY occurred_at`,
      )
      .all(uid, `${year}-01-01`, `${year}-12-31`);

    const weekday = db
      .prepare(
        `SELECT CAST(strftime('%w', occurred_at) AS INTEGER) AS weekday, SUM(amount_cents) AS amount_cents
         FROM transactions WHERE user_id = ? AND type = 'expense' AND occurred_at BETWEEN ? AND ?
         GROUP BY weekday`,
      )
      .all(uid, from, to);

    const topTransactions = db
      .prepare(
        `SELECT id, amount_cents, category, note, occurred_at FROM transactions
         WHERE user_id = ? AND type = 'expense' AND occurred_at BETWEEN ? AND ?
         ORDER BY amount_cents DESC LIMIT 5`,
      )
      .all(uid, from, to);

    res.json({
      period,
      range: { from, to },
      totals,
      days,
      dailyAvgExpense: days > 0 ? Math.round(totals.expense / days) : 0,
      top5: expenseByCategory(db, uid, from, to).slice(0, 5),
      topTransactions,
      series,
      weekday,
      heatmap: { year: Number(year), data: heatmap },
    });
  });

  return r;
}
