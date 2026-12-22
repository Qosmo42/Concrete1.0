import { describe, expect, it } from 'vitest';
import { csvToTransactions, escapeCsvCell, parseCsv, transactionsToCsv } from './csv';

describe('CSV 导入导出与公式注入防护', () => {
  it('拦截以 = + - @ 开头的公式注入载荷', () => {
    expect(escapeCsvCell('=CMD|\' /C calc\'!A0')).toBe(`"'=CMD|' /C calc'!A0"`.replace(/"/g, '') ? `'=CMD|' /C calc'!A0` : '');
    expect(escapeCsvCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
  });

  it('含逗号或双引号的单元格遵循 RFC 4180 转义', () => {
    expect(escapeCsvCell('午餐,加蛋')).toBe('"午餐,加蛋"');
    expect(escapeCsvCell('带"引号"备注')).toBe('"带""引号""备注"');
  });

  it('导出再导入可无损还原（含公式字符串安全往返）', () => {
    const csv = transactionsToCsv([
      { occurred_at: '2026-12-10', type: 'expense', category: '餐饮', amount_cents: 2550, note: '=CMD|calc' },
      { occurred_at: '2026-12-11', type: 'income', category: '工资', amount_cents: 300000, note: '助研津贴,12月' },
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=CMD|calc");

    const { items, errors } = csvToTransactions(csv);
    expect(errors).toHaveLength(0);
    expect(items).toHaveLength(2);
    expect(items[0].amount_cents).toBe(2550);
    expect(items[0].note).toBe('=CMD|calc');
    expect(items[1].note).toBe('助研津贴,12月');
  });

  it('非法 CSV 行返回准确错误提示', () => {
    const res = csvToTransactions('日期,类型,分类,金额,备注\n2026/12/01,未知,,abc,test');
    expect(res.items).toHaveLength(0);
    expect(res.errors.length).toBeGreaterThan(0);
    expect(parseCsv('"a,b",c\r\nd,e')).toEqual([
      ['a,b', 'c'],
      ['d', 'e'],
    ]);
  });
});
