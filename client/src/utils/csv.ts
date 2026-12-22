import type { TransactionInput, TxType } from '@/types';
import { centsToYuan, yuanToCents } from './money';

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * CSV 公式注入防护 + RFC 4180 转义：
 * 1. 首字符为 = + - @ 制表符/回车 时前置单引号，阻止 Excel/WPS 当作公式执行；
 * 2. 含逗号、双引号、换行的单元格用双引号包裹，内部双引号加倍。
 */
export function escapeCsvCell(value: unknown): string {
  let s = value == null ? '' : String(value);
  if (FORMULA_PREFIX.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

export const CSV_HEADER = ['日期', '类型', '分类', '金额', '备注'];

export function transactionsToCsv(items: TransactionInput[]): string {
  const rows = items.map((t) => [
    t.occurred_at,
    t.type === 'income' ? '收入' : '支出',
    t.category,
    // 金额为程序生成的纯数字，负号不会出现，因此不会被误转义
    centsToYuan(t.amount_cents),
    t.note,
  ]);
  // 前置 BOM，保证 Excel 打开中文不乱码
  return '\uFEFF' + toCsv([CSV_HEADER, ...rows]);
}

/** 解析 CSV（支持引号包裹、转义双引号、单元格内换行） */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export interface CsvImportResult {
  items: TransactionInput[];
  errors: string[];
}

/** 将 CSV 文本转换为待导入流水，逐行校验并收集错误 */
export function csvToTransactions(text: string): CsvImportResult {
  const rows = parseCsv(text);
  const items: TransactionInput[] = [];
  const errors: string[] = [];
  const body = rows[0]?.[0]?.includes('日期') ? rows.slice(1) : rows;
  body.forEach((r, idx) => {
    const line = idx + 2;
    const [date = '', typeText = '', category = '', amount = '', note = ''] = r.map((c) => c.trim());
    const unquote = (s: string) => (s.startsWith("'") && FORMULA_PREFIX.test(s.slice(1)) ? s.slice(1) : s);
    const type: TxType | null = typeText === '收入' || typeText === 'income' ? 'income' : typeText === '支出' || typeText === 'expense' ? 'expense' : null;
    const cents = yuanToCents(amount.replace(/[¥,\s]/g, ''));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return errors.push(`第 ${line} 行：日期格式错误`);
    if (!type) return errors.push(`第 ${line} 行：类型应为“收入”或“支出”`);
    if (!category) return errors.push(`第 ${line} 行：分类不能为空`);
    if (!Number.isFinite(cents) || cents <= 0) return errors.push(`第 ${line} 行：金额无效`);
    items.push({ occurred_at: date, type, category: category.slice(0, 20), amount_cents: cents, note: unquote(note).slice(0, 200) });
  });
  return { items, errors };
}
