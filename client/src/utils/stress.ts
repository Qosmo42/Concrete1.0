import type { Transaction } from '@/types';
import { toDateStr } from './date';

const CATS = ['餐饮', '交通', '购物', '娱乐', '学习', '居住', '医疗', '通讯'];
const NOTES = ['压测数据', '虚拟流水', '性能演示', '模拟消费', '批量生成'];

/** 性能压测：本地生成 N 条虚拟流水（不写入数据库），用于对比普通渲染与虚拟滚动 */
export function generateStressData(count = 5000): Transaction[] {
  const base = new Date();
  const items: Transaction[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - Math.floor(i / 20));
    const income = i % 17 === 0;
    items[i] = {
      id: -(i + 1),
      type: income ? 'income' : 'expense',
      amount_cents: income ? 50000 + ((i * 7919) % 300000) : 300 + ((i * 104729) % 40000),
      category: income ? '兼职' : CATS[i % CATS.length],
      note: `${NOTES[i % NOTES.length]} #${i + 1}`,
      occurred_at: toDateStr(d),
    };
  }
  return items;
}
