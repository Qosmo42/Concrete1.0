export const DEFAULT_CATEGORIES = {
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

/** 为新用户写入默认分类 */
export function createDefaultCategories(db, userId) {
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO categories (user_id, type, name, color) VALUES (?, ?, ?, ?)',
  );
  for (const type of ['expense', 'income']) {
    for (const [name, color] of DEFAULT_CATEGORIES[type]) stmt.run(userId, type, name, color);
  }
}

/** 包装事务：保证批量写入的原子性 */
export function withTransaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** 本地时区下的 YYYY-MM-DD */
export function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toMonthStr(d) {
  return toDateStr(d).slice(0, 7);
}

/** 'YYYY-MM' 偏移 n 个月 */
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return toMonthStr(d);
}

export function monthRange(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}
