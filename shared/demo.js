import { TODAY } from './money.js';

const open = '2025-02-01';
const cash = (id, name, kind, opening) => ({ id, name, kind, opening, date: open });
const category = (id, name, type, icon) => ({ id, name, type, icon });
export const demo = {
  today: TODAY,
  categories: [
    category('cat-1', 'Groceries', 'Expense', 'basket'), category('cat-2', 'Dining', 'Expense', 'coffee'),
    category('cat-3', 'Transport', 'Expense', 'car'), category('cat-4', 'Shopping', 'Expense', 'bag'),
    category('cat-5', 'Bills & utilities', 'Expense', 'bolt'), category('cat-6', 'Salary', 'Income', 'briefcase'),
    category('cat-7', 'Other income', 'Income', 'wallet'), category('cat-8', 'Housing', 'Expense', 'home'),
  ],
  accounts: [
    cash('a-1', 'Cash wallet', 'Cash', 350000),
    cash('a-2', 'City Bank', 'Bank', 3350000),
    { ...cash('a-3', 'City debit', 'Debit card', 0), bank: 'a-2', last4: '2086' },
    { ...cash('a-4', 'City Visa', 'Credit card', 0), limit: 2000000, statement: 840000, due: '2025-05-15', closing: 25, last4: '4812', cycleStart: '2025-03-26' },
    { ...cash('a-5', 'Monthly DPS', 'DPS', 2000000), institution: 'City Bank', first: '2025-05-20', maturity: '2025-12-20', installment: 400000, frequency: 'Monthly', funding: 'a-2', expected: 5400000 },
    { ...cash('a-6', 'Fixed deposit', 'FD', 8000000), institution: 'Green Bank', maturity: '2025-11-20', timing: 'At maturity', payout: 400000, funding: 'a-2', expected: 8400000 },
    { ...cash('a-7', 'Samira', 'Personal loan', 200000), direction: 'Lent', due: '2025-05-24', expected: 200000, funding: 'a-2', existing: true },
    { ...cash('a-8', 'Equity portfolio', 'Stock', 5200000), units: 100000000, funding: 'a-2', prices: [{ date: '2025-04-30', value: 84500 }, { date: TODAY, value: 68700 }] },
  ],
  entries: [
    { id: 'e-1', type: 'Income', amount: 4835000, date: '2025-04-28', account: 'a-2', category: 'cat-6', note: 'April salary' },
    { id: 'e-2', type: 'Expense', amount: 1985000, date: '2025-04-29', account: 'a-2', category: 'cat-8', note: 'April rent' },
    { id: 'e-3', type: 'Expense', amount: 840000, date: '2025-04-24', account: 'a-4', category: 'cat-4', note: 'Home essentials' },
    { id: 'e-4', type: 'Expense', amount: 1695000, date: '2025-05-05', account: 'a-2', category: 'cat-8', note: 'May rent' },
    { id: 'e-5', type: 'Transfer', amount: 100000, date: '2025-05-10', account: 'a-2', to: 'a-1' },
    { id: 'e-6', type: 'Income', amount: 5000000, date: '2025-05-11', account: 'a-2', category: 'cat-6' },
    { id: 'e-7', type: 'Expense', amount: 85000, date: TODAY, account: 'a-3', category: 'cat-1' },
    { id: 'e-8', type: 'Expense', amount: 1320000, date: '2025-05-02', account: 'a-2', category: 'cat-5', note: 'Annual insurance' },
  ],
  emis: [],
};

export const groups = {
  'Cash & banks': ['Cash', 'Bank'], Cards: ['Debit card', 'Credit card'],
  Savings: ['DPS', 'FD'], Loans: ['Personal loan', 'Institutional loan'], Investments: ['Stock', 'SIP'],
};
export const isCash = account => groups['Cash & banks'].includes(account?.kind);
export const isLoan = account => groups.Loans.includes(account?.kind);
export const isSavings = account => groups.Savings.includes(account?.kind);
export const isHolding = account => groups.Investments.includes(account?.kind);
export const groupOf = account => Object.keys(groups).find(key => groups[key].includes(account?.kind));

