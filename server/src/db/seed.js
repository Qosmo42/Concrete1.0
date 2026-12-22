import bcrypt from 'bcryptjs';
import { createDefaultCategories, withTransaction, toDateStr, toMonthStr } from './helpers.js';

export const DEMO_USERNAME = 'demo';
export const DEMO_PASSWORD = 'demo123456';

/** 可复现的伪随机数（mulberry32），保证每次重启生成的数据一致 */
function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOTES = {
  餐饮: ['食堂午餐', '黄焖鸡米饭', '奶茶', '和同门聚餐', '早餐包子豆浆', '外卖麻辣烫', '超市水果', '咖啡', '火锅 AA'],
  交通: ['地铁', '公交卡充值', '打车回校', '共享单车月卡', '高铁票'],
  购物: ['机械键盘', '冬季外套', '日用品', '运动鞋', '台灯', '书包', '洗护用品'],
  居住: ['房租', '水电费'],
  娱乐: ['电影票', '游戏点卡', '演唱会门票', 'KTV', '视频会员'],
  医疗: ['校医院挂号', '感冒药', '体检'],
  学习: ['专业书籍', '论文打印', '在线课程', '云服务器续费'],
  通讯: ['手机话费'],
};

export function seedDemoData(db) {
  const rng = createRng(20261220);
  const rand = (min, max) => Math.round(min + rng() * (max - min));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  withTransaction(db, () => {
    const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (username, password_hash, nickname) VALUES (?, ?, ?)')
      .run(DEMO_USERNAME, hash, '演示用户');
    const userId = Number(lastInsertRowid);
    createDefaultCategories(db, userId);

    const insertTx = db.prepare(
      `INSERT INTO transactions (user_id, type, amount_cents, category, note, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const add = (type, yuan, category, note, date) =>
      insertTx.run(userId, type, Math.round(yuan * 100), category, note, toDateStr(date));

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let back = 5; back >= 0; back--) {
      const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
      const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      const maxDay = back === 0 ? today.getDate() : lastDay;
      const day = (d) => new Date(first.getFullYear(), first.getMonth(), Math.min(d, maxDay));
      const randDay = () => day(rand(1, maxDay));

      // 固定收支
      if (maxDay >= 10) add('income', 3000, '工资', '助研津贴', day(10));
      add('expense', 1500, '居住', '房租', day(1));
      add('expense', 59, '通讯', '手机话费', day(Math.min(5, maxDay)));
      if (maxDay >= 15) add('expense', rand(80, 160), '居住', '水电费', day(15));
      if (first.getMonth() === 9) add('income', 8000, '奖学金', '学业奖学金', day(Math.min(20, maxDay)));
      if (rng() > 0.35) add('income', rand(600, 1500), '兼职', pick(['家教', '项目外包', '助教']), randDay());
      if (rng() > 0.5) add('income', rand(20, 120) + rng(), '理财', '余额宝收益', randDay());

      // 日常消费
      const meals = Math.round((maxDay / 30) * rand(16, 20));
      for (let i = 0; i < meals; i++) add('expense', rand(12, 68) + rand(0, 9) / 10, '餐饮', pick(NOTES.餐饮), randDay());
      for (let i = 0; i < Math.round((maxDay / 30) * 6); i++) add('expense', rand(3, 45), '交通', pick(NOTES.交通), randDay());
      for (let i = 0; i < rand(2, 4); i++) add('expense', rand(40, 420), '购物', pick(NOTES.购物), randDay());
      for (let i = 0; i < rand(1, 3); i++) add('expense', rand(30, 180), '娱乐', pick(NOTES.娱乐), randDay());
      for (let i = 0; i < rand(1, 2); i++) add('expense', rand(25, 200), '学习', pick(NOTES.学习), randDay());
      if (rng() > 0.6) add('expense', rand(15, 260), '医疗', pick(NOTES.医疗), randDay());
    }

    // 近两个月的分类预算
    const insertBudget = db.prepare(
      'INSERT OR REPLACE INTO budgets (user_id, month, category, limit_cents) VALUES (?, ?, ?, ?)',
    );
    const budgets = { 餐饮: 1200, 交通: 220, 购物: 600, 居住: 1700, 娱乐: 260, 学习: 300, 通讯: 100 };
    for (const back of [1, 0]) {
      const month = toMonthStr(new Date(today.getFullYear(), today.getMonth() - back, 1));
      for (const [cat, yuan] of Object.entries(budgets)) insertBudget.run(userId, month, cat, yuan * 100);
    }
  });
}
