import { describe, expect, it } from 'vitest';
import { centsToYuan, formatCNY, formatCompact, percentChange, sumCents, yuanToCents } from './money';

describe('金额精度治理工具（分 ↔ 元）', () => {
  it('彻底规避 0.1 + 0.2 浮点误差', () => {
    const a = yuanToCents('0.1');
    const b = yuanToCents('0.2');
    expect(a).toBe(10);
    expect(b).toBe(20);
    expect(sumCents([a, b])).toBe(30);
    expect(centsToYuan(sumCents([a, b]))).toBe('0.30');
  });

  it('常见易丢精度金额正确转换', () => {
    expect(yuanToCents('19.99')).toBe(1999);
    expect(yuanToCents('19.9')).toBe(1990);
    expect(yuanToCents('0.29')).toBe(29);
    expect(yuanToCents('123456.78')).toBe(12345678);
    expect(yuanToCents('1.234')).toBeNaN();
    expect(yuanToCents('abc')).toBeNaN();
  });

  it('格式化人民币与紧凑数字', () => {
    expect(formatCNY(123456)).toBe('¥1,234.56');
    expect(formatCNY(500, { sign: true })).toBe('+¥5.00');
    expect(formatCNY(-500)).toBe('-¥5.00');
    expect(formatCompact(1500000)).toBe('1.5万');
    expect(formatCompact(250000)).toBe('2.5k');
  });

  it('环比变化计算', () => {
    expect(percentChange(120, 100)).toBeCloseTo(20);
    expect(percentChange(80, 100)).toBeCloseTo(-20);
    expect(percentChange(100, 0)).toBeNull();
  });
});
