import { describe, expect, it } from 'vitest';
import { budgetHealthScore, budgetLevel, budgetRatio } from './budget';

describe('预算预警比例与健康度评分', () => {
  it('严格区分健康(<80%)、预警(80%~100%)与超支(>100%)', () => {
    expect(budgetLevel(7999, 10000)).toBe('safe');
    expect(budgetLevel(8000, 10000)).toBe('warning');
    expect(budgetLevel(10000, 10000)).toBe('warning');
    expect(budgetLevel(10001, 10000)).toBe('over');
    expect(budgetRatio(100, 0)).toBe(Infinity);
    expect(budgetRatio(0, 0)).toBe(0);
  });

  it('按分类限额加权计算健康评分', () => {
    expect(budgetHealthScore([])).toBe(100);
    expect(budgetHealthScore([{ spent_cents: 500, limit_cents: 1000 }])).toBe(100);
    expect(budgetHealthScore([{ spent_cents: 900, limit_cents: 1000 }])).toBe(60);
    expect(budgetHealthScore([{ spent_cents: 1200, limit_cents: 1000 }])).toBe(0);
  });
});
