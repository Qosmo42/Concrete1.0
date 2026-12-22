import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  computeBalances,
  formatPKR,
  getDailyExpenses,
  getMonthlyExpenses,
  getWeekRange,
  getWeeklyExpenses,
  validateBudgetInput,
  validateExpenseInput,
} from './hostel';
import type { Expense } from '../types/expense';

const sampleExpenses: Expense[] = [
  {
    id: '1',
    name: 'Breakfast',
    amount: 150,
    date: '2026-12-20',
    createdAt: '2026-12-20T08:00:00.000Z',
    updatedAt: '2026-12-20T08:00:00.000Z',
  },
  {
    id: '2',
    name: 'Lunch',
    amount: 200,
    date: '2026-12-20',
    createdAt: '2026-12-20T13:00:00.000Z',
    updatedAt: '2026-12-20T13:00:00.000Z',
  },
  {
    id: '3',
    name: 'Tea',
    amount: 50,
    date: '2026-12-19',
    createdAt: '2026-12-19T17:00:00.000Z',
    updatedAt: '2026-12-19T17:00:00.000Z',
  },
  {
    id: '4',
    name: 'Laundry',
    amount: 600,
    date: '2026-12-05',
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
  },
  {
    id: '5',
    name: 'Previous Month Hostel Mess',
    amount: 4000,
    date: '2026-11-25',
    createdAt: '2026-11-25T12:00:00.000Z',
    updatedAt: '2026-11-25T12:00:00.000Z',
  },
];

test('formatPKR formats Pakistani Rupees accurately', () => {
  assert.equal(formatPKR(20000), 'Rs 20,000');
  assert.equal(formatPKR(5000), 'Rs 5,000');
  assert.equal(formatPKR(150), 'Rs 150');
  assert.equal(formatPKR(-500), '-Rs 500');
  assert.equal(formatPKR(125.5), 'Rs 125.50');
});

test('validateExpenseInput accepts any free-text name and rejects invalid entries', () => {
  assert.equal(validateExpenseInput({ name: '   ', amount: 100, date: '2026-12-20' }).ok, false);
  assert.equal(validateExpenseInput({ name: 'Tea', amount: -50, date: '2026-12-20' }).ok, false);
  assert.equal(validateExpenseInput({ name: 'Tea', amount: 50, date: 'bad-date' }).ok, false);

  const valid = validateExpenseInput({ name: 'Chai & Paratha', amount: '220', date: '2026-12-20' });
  assert.equal(valid.ok, true);
  assert.equal(valid.data?.name, 'Chai & Paratha');
  assert.equal(valid.data?.amount, 220);
});

test('validateBudgetInput validates budget numbers', () => {
  assert.equal(validateBudgetInput(-1).ok, false);
  assert.equal(validateBudgetInput('').ok, true); // empty converts to 0 cleanly
  assert.equal(validateBudgetInput('20,000').data, 20000);
});

test('computeBalances subtracts total expenses from total budget accurately', () => {
  const b = computeBalances(sampleExpenses, 20000, '2026-12-20');
  assert.equal(b.totalBudget, 20000);
  assert.equal(b.totalExpenses, 5000);
  assert.equal(b.todayExpenses, 350);
  assert.equal(b.remainingBalance, 15000);
});

test('Daily, Weekly, and Monthly automatically read same records without duplication', () => {
  const daily = getDailyExpenses(sampleExpenses, '2026-12-20');
  assert.equal(daily.items.length, 2);
  assert.equal(daily.total, 350);

  // Sunday 2026-12-20 belongs to Mon 2026-12-14 .. Sun 2026-12-20
  const weekRange = getWeekRange('2026-12-20');
  assert.equal(weekRange.start, '2026-12-14');
  assert.equal(weekRange.end, '2026-12-20');

  const weekly = getWeeklyExpenses(sampleExpenses, '2026-12-20');
  assert.equal(weekly.items.length, 3);
  assert.equal(weekly.total, 400);
  assert.equal(weekly.byDay.length, 2); // Dec 20 and Dec 19

  // Monthly includes Dec 20, Dec 19, and Dec 5 (earlier week), but NOT Nov 25
  const monthlyDec = getMonthlyExpenses(sampleExpenses, 2026, 11);
  assert.equal(monthlyDec.items.length, 4);
  assert.equal(monthlyDec.total, 1000);

  // Previous month remains permanently accessible
  const monthlyNov = getMonthlyExpenses(sampleExpenses, 2026, 10);
  assert.equal(monthlyNov.items.length, 1);
  assert.equal(monthlyNov.total, 4000);
  assert.equal(monthlyNov.items[0].name, 'Previous Month Hostel Mess');

  // Verify no duplicate IDs inside any view
  const decIds = new Set(monthlyDec.items.map((e) => e.id));
  assert.equal(decIds.size, monthlyDec.items.length);

  // Next day boundary: shifting to Dec 21 shows 0 daily expenses while keeping Dec 20 in Weekly/Monthly
  assert.equal(addDays('2026-12-20', 1), '2026-12-21');
  assert.equal(getDailyExpenses(sampleExpenses, '2026-12-21').total, 0);
  assert.equal(getMonthlyExpenses(sampleExpenses, 2026, 11).total, 1000);
});
