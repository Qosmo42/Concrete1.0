import { days, monthEnd, months, roundedProduct, safe, slices, sum } from './money.js';
import { isCash, isHolding, isLoan } from './demo.js';

export const byId = (records, id) => records.find(record => record.id === id);
export const posted = (entry, date) => !entry.planned && !entry.reversed && entry.date <= date;
export const effectiveAccount = (state, id) => {
  const account = byId(state.accounts, id);
  return account?.kind === 'Debit card' ? account.bank : id;
};
export const priceAt = (account, date) => (account.prices || []).filter(price => price.date <= date)
  .sort((a, b) => b.date.localeCompare(a.date))[0];

export function effects(state, entry) {
  const changes = {};
  const apply = (account, amount) => {
    if (account) changes[account] = safe((changes[account] || 0) + amount);
  };
  const source = effectiveAccount(state, entry.account);
  const instrument = byId(state.accounts, entry.target);
  const cashDirection = instrument?.direction === 'Lent' ? 1 : -1;
  const principal = entry.amount - (entry.interest || 0) - (entry.fees || 0);
  switch (entry.type) {
    case 'Expense':
      apply(source, byId(state.accounts, source)?.kind === 'Credit card' ? entry.amount : -entry.amount);
      break;
    case 'Income': case 'Adjustment': case 'Interest receipt':
      apply(source, entry.amount);
      break;
    case 'Capitalized charge':
      apply(entry.target, entry.amount);
      break;
    case 'Transfer':
      apply(source, -entry.amount);
      apply(entry.to, entry.amount);
      break;
    case 'Contribution':
      apply(source, -entry.amount);
      apply(entry.target, entry.amount);
      break;
    case 'Open loan':
      apply(source, -cashDirection * entry.amount);
      apply(entry.target, entry.amount);
      break;
    case 'Maturity receipt':
      apply(source, entry.amount);
      apply(entry.target, -principal);
      break;
    case 'Payment':
      apply(source, cashDirection * entry.amount);
      apply(entry.target, -principal);
      break;
  }
  return changes;
}

export function flow(state, entry) {
  const loan = byId(state.accounts, entry.target);
  if (entry.type === 'Income' || entry.type === 'Interest receipt') return { income: entry.amount, expense: 0 };
  if (entry.type === 'Expense' || entry.type === 'Capitalized charge') return { income: 0, expense: entry.amount };
  if (entry.type === 'Maturity receipt') return { income: entry.interest || 0, expense: 0 };
  const receiving = loan?.direction === 'Lent';
  return entry.type === 'Payment'
    ? { income: receiving ? entry.interest || 0 : 0, expense: receiving ? 0 : (entry.interest || 0) + (entry.fees || 0) }
    : { income: 0, expense: 0 };
}

export function balances(state, date = state.today, entries = state.entries.filter(entry => posted(entry, date))) {
  const totals = Object.fromEntries(state.accounts.map(account => [account.id, account.date <= date ? account.opening : 0]));
  for (const entry of entries) {
    for (const [key, amount] of Object.entries(effects(state, entry))) totals[key] = safe((totals[key] || 0) + amount);
  }
  return totals;
}

export function balanceAfter(state, entry, account) {
  const ordered = state.entries.filter(row => posted(row, entry.date)).sort((a, b) => a.date.localeCompare(b.date));
  const index = ordered.findIndex(row => row.id === entry.id);
  return balances(state, entry.date, ordered.slice(0, index + 1))[account];
}

export function portfolio(state, date = state.today, entries = state.entries.filter(entry => posted(entry, date)), priceDate = date) {
  const totals = balances(state, date, entries);
  const categories = { cash: 0, savings: 0, investments: 0, receivable: 0, cards: 0, loans: 0 };
  const holdings = {};
  const unknown = [];
  for (const account of state.accounts.filter(item => item.date <= date)) {
    const value = totals[account.id];
    const add = (key, amount) => { categories[key] = safe(categories[key] + amount); };
    if (isCash(account)) add('cash', value);
    if (['DPS', 'FD'].includes(account.kind)) add('savings', value);
    if (account.kind === 'Credit card') add('cards', value);
    if (isLoan(account)) add(account.direction === 'Lent' ? 'receivable' : 'loans', value);
    if (isHolding(account)) {
      const quantity = safe((account.units || 0) + sum(entries.filter(e => e.type === 'Contribution' && e.target === account.id), e => e.units || 0));
      const price = priceAt(account, priceDate);
      const market = price ? roundedProduct(quantity, price.value, 1000000) : quantity ? null : 0;
      holdings[account.id] = { quantity, price, market, cost: value, gain: market == null ? null : market - value };
      if (market == null) unknown.push(account.name);
      else add('investments', market);
    }
  }
  const net = safe(categories.cash + categories.savings + categories.investments + categories.receivable - categories.cards - categories.loans);
  return { ...categories, totals, holdings, unknown, net };
}

export function loanSchedule(account, principal, afterPayments = 0) {
  if (!principal) return { rows: [], interest: 0, fees: 0, total: 0 };
  if (account.manual?.length) {
    const rows = [];
    let balance = principal;
    for (const row of account.manual.slice(afterPayments)) {
      if (row.principal > balance) return { problem: 'Lender principal exceeds the amount outstanding.', rows: [] };
      rows.push({ ...row, opening: balance, closing: balance - row.principal, total: safe(row.principal + row.interest + row.fees) });
      balance -= row.principal;
    }
    if (balance) return { problem: 'Lender schedule does not clear the remaining principal.', rows: [] };
    return summarize(rows);
  }
  const { rate, count, payment, due, fee = 0, scheduleMode } = account;
  if (rate == null || !count || !payment || !due) return { problem: 'Add a monthly rate, payment terms and due date to estimate interest.', rows: [] };
  let opening = principal;
  const rows = [];
  const remaining = Math.max(0, count - afterPayments);
  for (let index = 0; index < remaining && opening; index++) {
    const interest = roundedProduct(opening, rate, 100000000);
    const principalPaid = Math.min(opening, scheduleMode === 'Fixed principal' ? payment : payment - interest - fee);
    if (principalPaid <= 0) return { problem: 'Payment does not cover interest and fees.', rows: [] };
    rows.push({ date: months(due, index + afterPayments), opening, closing: opening - principalPaid,
      principal: principalPaid, interest, fees: fee, total: safe(principalPaid + interest + fee) });
    opening -= principalPaid;
  }
  return opening ? { problem: 'The entered payments do not clear the loan within the remaining term.', rows: [] } : summarize(rows);
}

function summarize(rows) {
  return { rows, interest: sum(rows, row => row.interest), fees: sum(rows, row => row.fees),
    total: sum(rows, row => row.total), payoff: rows.at(-1)?.date };
}

export function emiSchedule(plan) {
  const principal = slices(plan.principal, plan.count);
  const charges = slices(plan.charges, plan.count);
  return principal.map((amount, index) => ({
    date: months(plan.first, index), principal: amount, charges: charges[index], total: safe(amount + charges[index]),
  }));
}

export function plansFor(state, accountId) {
  return state.emis.filter(plan => plan.account === accountId && !byId(state.entries, plan.entry)?.reversed);
}

function cardBills(state, account) {
  const bills = new Map();
  const get = date => {
    if (!bills.has(date)) bills.set(date, {
      id: 'bill-' + account.id + '-' + date, date, principal: 0, baseRemaining: 0, parts: [],
    });
    return bills.get(date);
  };
  if (account.due && account.statement) {
    const bill = get(account.due);
    bill.principal = account.statement;
    bill.baseRemaining = account.statement;
  }
  for (const plan of plansFor(state, account.id)) {
    for (const [index, row] of emiSchedule(plan).entries()) {
      get(row.date).parts.push({ ...row, id: 'emi-' + plan.id + '-' + index, plan: plan.id, name: plan.name,
        principalRemaining: row.principal, chargesRemaining: row.charges, postedCharges: 0 });
    }
  }
  const ordered = [...bills.values()].sort((a, b) => a.date.localeCompare(b.date));
  const postings = state.entries.filter(e => posted(e, state.today) &&
    ['Payment', 'Capitalized charge'].includes(e.type) && e.target === account.id).sort((a, b) => a.date.localeCompare(b.date));
  for (const payment of postings) {
    if (payment.type === 'Capitalized charge') {
      let unallocated = payment.amount;
      const bill = ordered.find(row => row.id === payment.event);
      for (const part of bill?.parts || []) {
        const amount = Math.min(unallocated, part.chargesRemaining);
        part.chargesRemaining -= amount;
        part.postedCharges += amount;
        unallocated -= amount;
      }
      continue;
    }
    let charges = (payment.fees || 0) + (payment.interest || 0);
    let principal = payment.amount - charges;
    const candidates = payment.event ? ordered.filter(bill => bill.id === payment.event) : ordered;
    for (const bill of candidates) {
      const base = payment.emi ? 0 : Math.min(principal, bill.baseRemaining);
      bill.baseRemaining -= base;
      principal -= base;
      for (const part of bill.parts.filter(row => !payment.emi || payment.emi === row.plan)) {
        const capitalizedApplied = Math.min(principal, part.postedCharges);
        part.postedCharges -= capitalizedApplied;
        principal -= capitalizedApplied;
        const principalApplied = Math.min(principal, part.principalRemaining);
        const chargesApplied = Math.min(charges, part.chargesRemaining);
        part.principalRemaining -= principalApplied;
        part.chargesRemaining -= chargesApplied;
        principal -= principalApplied;
        charges -= chargesApplied;
      }
    }
  }
  return ordered.map(bill => {
    const parts = bill.parts.map(part => ({ ...part, remaining: part.principalRemaining + part.chargesRemaining + part.postedCharges,
      paid: part.total - part.principalRemaining - part.chargesRemaining - part.postedCharges }));
    const amount = safe(bill.principal + sum(parts, part => part.total));
    const remain = safe(bill.baseRemaining + sum(parts, part => part.remaining));
    return { ...bill, parts, amount, remain, paid: amount - remain, fees: sum(parts, part => part.chargesRemaining) };
  });
}

export function emiDetails(state, plan) {
  const account = byId(state.accounts, plan.account);
  return account ? cardBills(state, account).flatMap(bill => bill.parts.filter(row => row.plan === plan.id)) : [];
}

export function scheduledLoan(state, account) {
  const payments = state.entries.filter(e => posted(e, state.today) && e.type === 'Payment' && e.target === account.id &&
    e.event?.startsWith('loan-' + account.id + '-'));
  const principal = balances(state)[account.id];
  const tracked = sum(payments, e => e.amount - (e.interest || 0) - (e.fees || 0));
  const schedule = loanSchedule(account, safe(principal + tracked));
  if (schedule.problem) return schedule;
  let current = principal;
  const rows = schedule.rows.map(row => {
    const key = 'loan-' + account.id + '-' + row.date;
    const paid = payments.filter(entry => entry.event === key);
    const interest = Math.max(0, row.interest - sum(paid, entry => entry.interest || 0));
    const fees = Math.max(0, row.fees - sum(paid, entry => entry.fees || 0));
    const principal = Math.min(current, Math.max(0, row.principal -
      sum(paid, entry => entry.amount - (entry.interest || 0) - (entry.fees || 0))));
    const opening = current;
    current -= principal;
    return { ...row, id: key, opening, closing: current, principal, interest, fees, total: safe(principal + interest + fees) };
  }).filter(row => row.total);
  return summarize(rows);
}

export function obligations(state, through, includePaid = false) {
  const results = [];
  const postedEntries = state.entries.filter(e => posted(e, state.today));
  const totals = balances(state);
  const add = (event, matched = 0) => {
    if (!event.date || event.date > through) return;
    const paid = sum(postedEntries.filter(e => e.event === event.id), e => e.amount) + matched;
    const remain = Math.max(0, event.amount - paid);
    if (remain || includePaid) results.push({ ...event, remain, paid, status: !remain ? 'Paid' : event.date < state.today ? 'Overdue' : 'Planned' });
  };
  for (const account of state.accounts.filter(a => !a.archived)) {
    const { id, kind, funding, due, maturity, payout, opening } = account;
    const payment = { type: 'Payment', target: id, account: funding, name: account.name };
    if (kind === 'Credit card') {
      for (const bill of cardBills(state, account)) {
        if (bill.date <= through && (bill.remain || includePaid)) results.push({
          ...payment, ...bill, label: 'Credit card bill',
          status: !bill.remain ? 'Paid' : bill.date < state.today ? 'Overdue' : 'Planned',
        });
      }
    }
    if (kind === 'DPS') {
      for (let index = 0; index < 1200 && account.first; index++) {
        const date = account.frequency === 'Weekly' ? days(account.first, index * 7) : months(account.first, index);
        if (date > maturity || date > through) break;
        add({ ...payment, type: 'Contribution', id: 'dps-' + id + '-' + date, date, amount: account.installment, label: 'DPS installment' });
      }
    }
    if (kind === 'FD') {
      if (['Weekly', 'Monthly'].includes(account.timing)) {
        for (let index = 1; index <= 1200; index++) {
          const date = account.timing === 'Weekly' ? days(account.date, index * 7) : months(account.date, index);
          if (date > maturity || date > through) break;
          add({ ...payment, type: 'Interest receipt', id: 'interest-' + id + '-' + date, date, amount: payout, label: 'FD interest', incoming: true });
        }
      }
      if (totals[id] > 0 || includePaid) {
        const interest = account.timing === 'At maturity' ? payout || 0 : 0;
        const funded = opening + sum(postedEntries.filter(e => e.target === id && e.type === 'Contribution'), e => e.amount);
        const paidInterest = sum(postedEntries.filter(e => e.event === 'fd-' + id), e => e.interest || 0);
        add({ ...payment, type: 'Maturity receipt', id: 'fd-' + id, date: maturity,
          amount: safe(funded + interest), interest: Math.max(0, interest - paidInterest), incoming: true, label: 'FD maturity' });
      }
    }
    if (isLoan(account)) {
      const payments = postedEntries.filter(e => e.target === id && e.type === 'Payment');
      const schedule = scheduledLoan(state, account);
      if (account.direction !== 'Lent' && schedule.rows.length) {
        for (const row of schedule.rows.filter(row => row.date <= through)) results.push({
          ...payment, ...row, amount: row.total, remain: row.total, paid: 0,
          status: row.date < state.today ? 'Overdue' : 'Planned', label: 'Loan payment',
        });
      } else if (totals[id] > 0 && due && account.expected) {
        const paid = sum(payments.filter(e => e.event === 'loan-' + id), e => e.amount);
        add({ ...payment, id: 'loan-' + id, date: due, amount: Math.min(account.expected, totals[id] + paid),
          incoming: account.direction === 'Lent', label: account.direction === 'Lent' ? 'Personal loan receipt' : 'Loan payment' });
      }
    }
  }
  return results.sort((a, b) => a.date.localeCompare(b.date));
}

export function forecast(state, through) {
  const planned = [];
  for (const row of state.entries.filter(e => !e.reversed)) {
    if (row.planned && row.date <= through) planned.push(row);
    if (!row.repeat) continue;
    for (let index = 1; index <= 500; index++) {
      const date = row.repeat === 'Weekly' ? days(row.date, index * 7) : months(row.date, index);
      if (date > through || row.repeatEnd && date > row.repeatEnd) break;
      const occurrence = 'repeat-' + row.id + '-' + date;
      if (date >= state.today && !state.entries.some(entry => !entry.reversed && entry.event === occurrence)) {
        planned.push({ ...row, date, id: occurrence, event: occurrence, planned: true });
      }
    }
  }
  const external = obligations(state, through).map(event => ({
    ...event, id: event.id, event: event.id, date: event.date < state.today ? state.today : event.date,
    amount: event.remain, interest: Math.min(event.interest || 0, event.remain),
    fees: Math.min(event.fees || 0, Math.max(0, event.remain - (event.interest || 0))), planned: true,
  }));
  // Credit payments without a designated account still affect total cash.
  const fallback = state.accounts.find(a => isCash(a) && !a.archived)?.id;
  return [...planned, ...external].map(row => ({ ...row, account: row.account || fallback }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function report(state, future = false) {
  const first = state.today.slice(0, 7) + '-01';
  const recorded = state.entries.filter(e => posted(e, state.today));
  const projected = future ? forecast(state, monthEnd(months(first, 2))) : [];
  let running = portfolio(state).cash;
  const shortfall = projected.find(e => {
    const moves = effects(state, e);
    running += sum(state.accounts.filter(isCash), a => moves[a.id] || 0);
    return running < 0;
  });
  const periods = [0, 1, 2].map(i => {
    const start = months(first, i + (future ? 0 : -2));
    const end = future ? monthEnd(start) : [monthEnd(start), state.today].sort()[0];
    const entries = [...recorded, ...projected].filter(item => item.date >= start && item.date <= end);
    const snapshot = portfolio(state, end, [...recorded, ...projected].filter(item => item.date <= end), future ? state.today : end);
    return { start, end, entries, ...snapshot,
      income: sum(entries, entry => flow(state, entry).income), expense: sum(entries, entry => flow(state, entry).expense) };
  });
  return { periods, shortfall, projected };
}

export function description(state, entry) {
  const category = byId(state.categories, entry.category);
  const account = byId(state.accounts, entry.account);
  const target = byId(state.accounts, entry.target);
  const title = entry.note || category?.name || entry.label || ({
    'Open loan': target?.direction === 'Lent' ? 'Money lent' : 'Money borrowed',
    Payment: target?.direction === 'Lent' ? 'Repayment received' : 'Payment recorded',
    Adjustment: 'Balance adjustment',
  }[entry.type] || entry.type);
  const sub = entry.type === 'Transfer' ? [account?.name, byId(state.accounts, entry.to)?.name].filter(Boolean).join(' → ')
    : [account?.name, target?.name].filter(Boolean).join(' · ');
  const { income, expense } = flow(state, entry);
  const amount = ['Expense', 'Contribution', 'Capitalized charge'].includes(entry.type) ? -entry.amount
    : entry.type === 'Payment' && target?.direction !== 'Lent' ? -entry.amount : entry.amount;
  return { title, sub, amount, icon: category?.icon || ({ Transfer: 'transfer', Payment: 'card', Contribution: 'savings' }[entry.type] || 'receipt'),
    positive: income > expense || target?.direction === 'Lent' && entry.type === 'Payment' };
}

