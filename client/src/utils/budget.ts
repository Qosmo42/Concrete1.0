export type BudgetLevel = 'safe' | 'warning' | 'over';

/** 预算使用比例（0~∞），限额为 0 时视为已超支（有支出）或 0 */
export function budgetRatio(spentCents: number, limitCents: number): number {
  if (limitCents <= 0) return spentCents > 0 ? Infinity : 0;
  return spentCents / limitCents;
}

/** 超过 80% 琥珀黄预警，超过 100% 珊瑚红超支 */
export function budgetLevel(spentCents: number, limitCents: number): BudgetLevel {
  const r = budgetRatio(spentCents, limitCents);
  if (r > 1) return 'over';
  if (r >= 0.8) return 'warning';
  return 'safe';
}

export const LEVEL_META: Record<BudgetLevel, { label: string; color: string; bar: string }> = {
  safe: { label: '健康', color: 'text-income', bar: 'bg-income' },
  warning: { label: '预警', color: 'text-warn', bar: 'bg-warn' },
  over: { label: '超支', color: 'text-expense', bar: 'bg-expense' },
};

/** 预算健康度评分（0~100）：按各分类使用率加权 */
export function budgetHealthScore(items: { spent_cents: number; limit_cents: number }[]): number {
  if (!items.length) return 100;
  const totalLimit = items.reduce((a, b) => a + b.limit_cents, 0) || 1;
  const penalty = items.reduce((acc, b) => {
    const r = budgetRatio(b.spent_cents, b.limit_cents);
    const p = r > 1 ? 1 : r >= 0.8 ? 0.4 : 0;
    return acc + (p * b.limit_cents) / totalLimit;
  }, 0);
  return Math.max(0, Math.round(100 - penalty * 100));
}
