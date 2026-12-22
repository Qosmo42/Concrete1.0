import { decimal, id, major, months, money, safe, units, validDate } from './money.js';
import { groups, isCash, isHolding, isLoan } from './demo.js';
import { balances, byId, effectiveAccount, effects, obligations, portfolio } from './ledger.js';

const principalFor = entry => entry.amount - (entry.interest || 0) - (entry.fees || 0);
const requireValue = (condition, message) => { if (!condition) throw Error(message); };
const dateValue = (value, label, optional = false) => {
  if (!value && optional) return undefined;
  requireValue(validDate(value), 'Enter a valid ' + label + ' in YYYY-MM-DD format.');
  return value;
};
const textValue = (value, label) => {
  const trimmed = (value || '').trim();
  requireValue(trimmed.length > 0 && trimmed.length <= 100, 'Enter ' + label + ' with up to 100 characters.');
  return trimmed;
};
function amountValue(value, label, allowZero = false, optional = false, precision = 2) {
  if (optional && (value == null || value === '')) return undefined;
  const amount = decimal(value, precision);
  requireValue(amount != null && (allowZero || amount > 0), 'Enter ' + label + ' as ' +
    (allowZero ? 'zero or a positive amount' : 'a positive amount') + ' with up to ' + precision + ' decimal places.');
  return amount;
}
function countValue(value, label, limit = 600, optional = false) {
  if (optional && !value) return undefined;
  const count = Number(value);
  requireValue(/^\d+$/.test(value) && count > 0 && count <= limit, 'Enter ' + label + ' from 1 to ' + limit + '.');
  return count;
}
const cashAccount = (state, key) => {
  const account = byId(state.accounts, key);
  requireValue(isCash(account) && !account.archived, 'Choose an active cash or bank account.');
  return account;
};

function verify(state) {
  const running = Object.fromEntries(state.accounts.map(a => [a.id, a.opening]));
  const ordered = state.entries.filter(e => !e.planned && !e.reversed).sort((a, b) => a.date.localeCompare(b.date));
  for (const row of ordered) {
    for (const [key, delta] of Object.entries(effects(state, row))) {
      const account = byId(state.accounts, key);
      requireValue(account && row.date >= account.date, 'This entry predates a linked account or agreement.');
      running[key] = safe(running[key] + delta);
      if (isLoan(account) || ['Credit card', 'FD'].includes(account.kind)) {
        requireValue(running[key] >= 0, 'This change would make a later balance negative on ' + row.date + '.');
      }
    }
  }
  portfolio(state);
  return state;
}

function saveEntry(state, entry) {
  const previous = byId(state.entries, entry.id);
  const entries = previous ? state.entries.map(e => e.id === entry.id ? entry : e) : [...state.entries, entry];
  return verify({ ...state, entries });
}

export function saveTransaction(state, draft, entryId = id()) {
  const old = byId(state.entries, entryId);
  requireValue(!old?.reversed, 'A reversed entry cannot be edited.');
  const type = draft.type;
  const date = dateValue(draft.date, 'entry date');
  const amount = amountValue(draft.amount, 'an amount');
  const note = (draft.note || '').trim().slice(0, 240);
  const planned = date > state.today || draft.status === 'Planned';
  const account = byId(state.accounts, draft.account);
  const target = byId(state.accounts, draft.target);
  const out = { id: entryId, type, date, amount, note, planned, account: account?.id, event: draft.event || undefined };
  if (type === 'Personal loan') {
    cashAccount(state, draft.account);
    requireValue(!planned, 'Use an existing or new agreement dated on or before the demo date.');
    return saveInstrument(state, { ...draft, kind: 'Personal loan', opening: draft.amount, funding: draft.account,
      existing: 'New loan', date }, draft.target || id(), entryId);
  }
  if (type === 'Capitalized charge') {
    requireValue(target?.kind === 'Credit card' && !planned, 'Choose a card bill and use a date on or before today.');
    const before = { ...state, entries: state.entries.filter(e => e.id !== entryId) };
    const bill = obligations(before, months(state.today, 36)).find(e => e.id === out.event && e.target === target.id);
    requireValue(bill && amount <= bill.fees, 'The amount exceeds the unposted charges for this bill.');
    requireValue(!old || !state.entries.some(e => e.event === out.event && e.type === 'Payment' && !e.reversed),
      'Reverse linked payments before editing posted charges.');
    return { state: saveEntry(state, { ...out, target: target.id }), id: entryId };
  }
  if (type === 'Expense') {
    requireValue(account && !account.archived && (isCash(account) || ['Credit card', 'Debit card'].includes(account.kind)),
      'Choose a payment source.');
  } else cashAccount(state, draft.account);

  if (['Expense', 'Income'].includes(type)) {
    const category = byId(state.categories, draft.category);
    requireValue(category?.type === type && (!category.archived || old?.category === category.id), 'Choose a category.');
    out.category = category.id;
    out.repeat = draft.repeat && draft.repeat !== 'None' ? draft.repeat : undefined;
    out.repeatEnd = out.repeat ? dateValue(draft.repeatEnd, 'repeat end date', true) : undefined;
    requireValue(!out.repeatEnd || out.repeatEnd >= date, 'The repeat end date must follow its first occurrence.');
    const emi = state.emis.find(plan => plan.entry === entryId);
    requireValue(!emi || type === 'Expense' && !planned && account.id === emi.account && amount >= emi.principal,
      'Keep the original card and financed principal for this installment purchase.');
  }
  if (type === 'Transfer') {
    cashAccount(state, draft.to);
    requireValue(draft.to !== draft.account, 'Choose a different destination account.');
    out.to = draft.to;
  }
  if (['Contribution', 'Payment', 'Interest receipt', 'Maturity receipt'].includes(type)) {
    requireValue(target && !target.archived, 'Choose the related account or agreement.');
    out.target = target.id;
  }
  if (type === 'Contribution') {
    requireValue(target.kind === 'DPS' || isHolding(target), 'Choose a DPS or investment.');
    if (isHolding(target)) out.units = amountValue(draft.units, 'units', false, false, 6);
  }
  if (['Payment', 'Maturity receipt'].includes(type)) {
    requireValue(type === 'Payment' ? isLoan(target) || target.kind === 'Credit card' : target.kind === 'FD',
      'Choose the matching agreement.');
    out.interest = amountValue(draft.interest || '0', 'interest', true);
    out.fees = amountValue(draft.fees || '0', 'fees', true);
    requireValue(out.interest + out.fees <= amount, 'Interest and fees cannot exceed the payment.');
    const principal = amount - out.interest - out.fees;
    const totals = balances({ ...state, entries: state.entries.filter(e => e.id !== entryId) }, date);
    requireValue(principal <= totals[target.id], 'Only ' + money(totals[target.id]) + ' of principal remains.');
    out.emi = draft.emi || undefined;
  }
  if (type === 'Interest receipt') requireValue(target.kind === 'FD', 'Choose the fixed deposit.');
  if (out.event && !planned) {
    requireValue(!out.event.startsWith('repeat-') || !state.entries.some(e =>
      e.event === out.event && e.id !== entryId && !e.reversed && !e.planned), 'This recurring entry is already recorded.');
    const beforeEdit = { ...state, entries: state.entries.filter(e => e.id !== entryId) };
    const event = obligations(beforeEdit, months(state.today, 36), true).find(e => e.id === out.event);
    requireValue(!event || amount <= event.remain, 'Only ' + money(event?.remain) + ' remains unpaid.');
    if (event?.parts) {
      requireValue(out.fees + out.interest <= event.fees && principalFor(out) <= event.remain - event.fees,
        'Review the split between remaining principal and charges on this bill.');
    } else if (event?.principal != null) {
      requireValue(out.fees <= event.fees && out.interest <= event.interest && principalFor(out) <= event.principal,
        'Review the remaining principal, interest and fees for this installment.');
    }
  }
  requireValue(['Expense', 'Income', 'Transfer', 'Contribution', 'Payment', 'Interest receipt', 'Maturity receipt'].includes(type), 'Choose an entry type.');
  return { state: saveEntry(state, out), id: entryId };
}

export function paymentDraft(event, today) {
  const amount = event.remain ?? event.amount;
  const interest = Math.min(amount, event.interest || 0);
  return { type: event.type, target: event.target, date: today, account: event.account ?? '',
    amount: major(amount), interest: major(interest), fees: major(Math.min(amount - interest, event.fees || 0)),
    category: event.category, note: event.note, to: event.to, event: event.event || event.id, status: 'Recorded' };
}

export function transactionDraft(entry, today, patch = {}) {
  return entry ? { ...entry, amount: major(entry.amount), interest: major(entry.interest), fees: major(entry.fees),
    units: entry.units == null ? '' : String(entry.units / 1000000), status: entry.planned ? 'Planned' : 'Recorded', ...patch }
    : { type: 'Expense', date: today, status: 'Recorded', ...patch };
}

export function reverseEntry(state, key) {
  const entry = byId(state.entries, key);
  requireValue(entry && !entry.reversed, 'This entry cannot be reversed again.');
  if (entry.type === 'Capitalized charge') {
    requireValue(!state.entries.some(e => e.event === entry.event && e.type === 'Payment' && !e.reversed),
      'Reverse linked payments before reversing posted charges.');
  }
  if (entry.type === 'Expense') {
    const plan = state.emis.find(e => e.entry === key);
    const linked = plan && state.entries.some(e => !e.reversed && (e.emi === plan.id ||
      e.target === plan.account && e.event?.startsWith('bill-' + plan.account)));
    requireValue(!linked, 'Reverse the linked installment payments before reversing this purchase.');
  }
  return saveEntry(state, { ...entry, reversed: true, reversedOn: state.today });
}

export function instrumentDraft(account, today, kind = 'Bank') {
  if (!account) return { kind, date: today, direction: 'Borrowed', existing: 'Already in progress', frequency: 'Monthly',
    timing: 'At maturity', scheduleMode: 'Fixed payment', manual: '' };
  const result = { ...account, existing: account.existing === false ? 'New loan' : 'Already in progress' };
  for (const key of ['opening','limit','statement','available','installment','expected','payout','payment','fee','original']) {
    result[key] = major(account[key]);
  }
  result.rate = account.rate == null ? '' : String(account.rate / 1000000);
  result.units = account.units == null ? '' : String(account.units / 1000000);
  result.manual = (account.manual || []).map(r => [r.date, major(r.principal), major(r.interest), major(r.fees)].join(', ')).join('\n');
  return result;
}

export function saveInstrument(state, draft, key = id(), openingId = id()) {
  const previous = byId(state.accounts, key);
  const { kind } = draft;
  requireValue(Object.values(groups).flat().includes(kind), 'Choose an account type.');
  const name = textValue(draft.name, 'a nickname');
  const date = dateValue(draft.date, 'opening date');
  requireValue(date <= state.today, 'The opening date must be on or before the demo date.');
  const account = { id: key, name, kind, date, opening: kind === 'Debit card' ? 0 : amountValue(draft.opening, 'an opening amount', true) };
  let entries = state.entries;
  if (kind === 'Debit card') {
    const bank = cashAccount(state, draft.bank);
    requireValue(bank.kind === 'Bank', 'Link the debit card to a bank account.');
    requireValue(!previous || previous.bank === bank.id || !entries.some(e => e.account === key && !e.reversed),
      'A card with activity must keep its linked bank.');
    account.bank = bank.id;
  }
  if (kind.includes('card')) {
    requireValue(!draft.last4 || /^\d{4}$/.test(draft.last4), 'Use exactly four digits or leave the field blank.');
    account.last4 = draft.last4 || '';
  }
  if (kind === 'Credit card') {
    account.limit = amountValue(draft.limit, 'a credit limit');
    account.statement = amountValue(draft.statement || '0', 'the unpaid statement amount', true);
    account.available = amountValue(draft.available, 'available credit', true, true);
    account.closing = countValue(draft.closing, 'a closing day', 31);
    account.due = dateValue(draft.due, 'statement due date');
    account.cycleStart = dateValue(draft.cycleStart, 'cycle start date', true);
  }
  if (['DPS', 'FD'].includes(kind)) {
    account.institution = textValue(draft.institution, 'an institution');
    account.maturity = dateValue(draft.maturity, 'maturity date');
    requireValue(account.maturity >= date, 'Maturity cannot be before the opening date.');
    account.funding = cashAccount(state, draft.funding).id;
    account.expected = amountValue(draft.expected, 'expected maturity proceeds', true, true);
    const conflict = entries.some(e => e.target === key && !e.reversed && !e.planned && e.date > account.maturity);
    requireValue(!conflict, 'The revised maturity conflicts with a confirmed receipt or contribution.');
    if (kind === 'DPS') {
      account.first = dateValue(draft.first, 'next or first installment date');
      requireValue(account.first >= date && account.first <= account.maturity, 'The installment date must be within the savings term.');
      account.frequency = draft.frequency;
      account.installment = amountValue(draft.installment, 'an installment amount');
    } else {
      account.timing = draft.timing;
      account.payout = amountValue(draft.payout || '0', 'the interest amount', true);
      account.rate = amountValue(draft.rate, 'an annual interest rate', true, true, 6);
      if (!previous && draft.existing === 'New deposit') {
        account.opening = 0;
        entries = [...entries, { id: openingId, type: 'Contribution', account: account.funding, target: key,
          date, amount: amountValue(draft.opening, 'a deposit amount'), note: 'FD opening deposit' }];
        if (account.timing === 'Upfront' && account.payout > 0) entries.push({
          id: openingId + '-interest', type: 'Interest receipt', account: account.funding, target: key,
          date, amount: account.payout, note: 'Upfront FD interest',
        });
      }
    }
  }
  if (isLoan(account)) {
    account.direction = kind === 'Institutional loan' ? 'Borrowed' : draft.direction;
    requireValue(['Borrowed', 'Lent'].includes(account.direction), 'Choose a loan direction.');
    requireValue(!previous || previous.direction === account.direction, 'The direction of an existing agreement is fixed.');
    account.lender = kind === 'Institutional loan' ? draft.lender : 'Person';
    account.funding = cashAccount(state, draft.funding).id;
    account.existing = draft.existing !== 'New loan';
    account.due = dateValue(draft.due, 'next due date', true);
    account.expected = amountValue(draft.expected, 'expected principal payment', true, true);
    account.original = amountValue(draft.original, 'the original principal', true, true);
    account.rate = amountValue(draft.rate, 'a monthly percentage', true, true, 6);
    account.count = countValue(draft.count, 'the installment count', 600, true);
    account.payment = amountValue(draft.payment, 'a payment amount', false, true);
    account.fee = amountValue(draft.fee, 'a periodic fee', true, true);
    account.scheduleMode = draft.scheduleMode;
    if (draft.manual?.trim()) {
      account.manual = draft.manual.trim().split(/\r?\n/).map(line => {
        const [rawDate, principal, interest, fees] = line.split(',').map(value => value.trim());
        return { date: dateValue(rawDate, 'schedule date'), principal: amountValue(principal, 'scheduled principal', true),
          interest: amountValue(interest, 'scheduled interest', true), fees: amountValue(fees, 'scheduled fees', true) };
      }).sort((a, b) => a.date.localeCompare(b.date));
      requireValue(new Set(account.manual.map(row => row.date)).size === account.manual.length, 'Use one schedule row per date.');
    }
    if (!previous && !account.existing) {
      account.opening = 0;
      entries = [...entries, { id: openingId, type: 'Open loan', account: account.funding, target: key,
        date, amount: amountValue(draft.opening, 'the loan principal') }];
    }
  }
  if (isHolding(account)) {
    account.funding = cashAccount(state, draft.funding).id;
    account.units = amountValue(draft.units || '0', 'opening units', true, false, 6);
    account.prices = previous?.prices || [];
  }
  if (previous) account.archived = previous.archived;
  const accounts = previous ? state.accounts.map(a => a.id === key ? account : a) : [...state.accounts, account];
  return { state: verify({ ...state, accounts, entries }), id: key, entry: entries !== state.entries ? openingId : undefined };
}

export function saveAdjustment(state, account, value, date, note, key = id()) {
  cashAccount(state, account);
  const parsed = String(value || '').trim();
  const entered = amountValue(parsed.replace(/^-/, ''), 'the counted balance', true) * (parsed.startsWith('-') ? -1 : 1);
  dateValue(date, 'adjustment date');
  requireValue(date <= state.today, 'Use a date on or before the demo date.');
  const amount = safe(entered - balances(state, date)[account]);
  requireValue(amount !== 0, 'The counted balance already matches the ledger.');
  return { state: saveEntry(state, { id: key, type: 'Adjustment', account, amount, date, note: textValue(note, 'an adjustment reason') }), id: key };
}

export function savePrice(state, key, draft) {
  const account = byId(state.accounts, key);
  requireValue(isHolding(account), 'Choose an investment.');
  const value = amountValue(draft.price, 'a unit price', true);
  const date = dateValue(draft.date, 'price date');
  requireValue(date >= account.date && date <= state.today, 'Enter a price date within the holding’s recorded history.');
  const prices = [...account.prices.filter(p => p.date !== date), { value, date }].sort((a, b) => b.date.localeCompare(a.date));
  return verify({ ...state, accounts: state.accounts.map(a => a.id === key ? { ...a, prices } : a) });
}

export function saveEmi(state, key, draft, planId = id()) {
  const entry = byId(state.entries, key);
  const card = byId(state.accounts, entry?.account);
  requireValue(entry?.type === 'Expense' && !entry.planned && !entry.reversed && card?.kind === 'Credit card', 'Choose a posted card purchase.');
  requireValue(!state.emis.some(e => e.entry === key), 'The purchase already has an installment plan.');
  const principal = amountValue(draft.principal, 'the financed principal');
  const charges = amountValue(draft.charges, 'fees or interest. Enter zero for a free plan', true);
  const count = countValue(draft.count, 'the installment count', 120);
  const first = dateValue(draft.first, 'first due date');
  requireValue(principal <= entry.amount && first >= entry.date, 'Use principal within the purchase amount and a date on or after the purchase.');
  const plan = { id: planId, account: card.id, entry: key, name: entry.note || byId(state.categories, entry.category)?.name || 'Card purchase',
    principal, charges, count, first };
  const statement = entry.date <= state.today && card.due && entry.date <= card.due
    ? Math.max(0, (card.statement || 0) - principal) : card.statement;
  return { state: { ...state, emis: [...state.emis, plan], accounts: state.accounts.map(a => a.id === card.id ? { ...a, statement } : a) }, id: planId };
}

export function archiveAccount(state, key) {
  const account = byId(state.accounts, key);
  requireValue(account && !balances(state)[key] && !state.accounts.some(a => !a.archived && (a.bank === key || a.funding === key)) &&
    !obligations(state, months(state.today, 24)).some(e => e.target === key) &&
    !state.entries.some(e => e.planned && !e.reversed && (e.account === key || e.to === key || e.target === key)),
  'Clear its balance and transfer or reassign linked commitments before archiving.');
  return { ...state, accounts: state.accounts.map(a => a.id === key ? { ...a, archived: true } : a) };
}

export function saveCategory(state, draft, key = id()) {
  const name = textValue(draft.name, 'a category name');
  requireValue(['Income', 'Expense'].includes(draft.type), 'Choose income or expense.');
  const match = state.categories.find(c => c.type === draft.type && c.name.toLowerCase() === name.toLowerCase() && c.id !== key);
  requireValue(!match || match.archived, 'A category with that name already exists.');
  if (match?.archived) {
    requireValue(draft.restore === true, 'This name is archived. Restore the existing category to use it again.');
  }
  const existing = match || byId(state.categories, key);
  const record = { ...existing, id: existing?.id || key, name, type: draft.type, icon: existing?.icon || 'tag', archived: false };
  return { state: { ...state, categories: existing ? state.categories.map(c => c.id === record.id ? record : c)
    : [...state.categories, record] }, id: record.id };
}

