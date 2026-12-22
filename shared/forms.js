import { groups, isCash, isHolding, isLoan } from './demo.js';
import { byId } from './ledger.js';

export const types = ['Expense', 'Income', 'Transfer', 'Payment', 'Contribution', 'Personal loan'];
export const kinds = Object.values(groups).flat();
const option = (value, label = value) => ({ value, label });
const choices = values => values.map(value => option(value));
const field = (key, label, input = 'text', options) => ({ key, label, input, options });
const select = (key, label, values) => field(key, label, 'select', choices(values));
const amount = (key, label) => field(key, label, 'amount');
const date = (key, label) => field(key, label, 'date');
const named = items => items.map(item => option(item.id, item.name));
const cash = state => state.accounts.filter(account => !account.archived && isCash(account));
const accountField = (key, label, items) => field(key, label, 'select', named(items));
const cashField = (state, key, label) => accountField(key, label, cash(state));

export function transactionFields(state, draft, { locked = false, edit = false } = {}) {
  const { type, category } = draft;
  const accounts = state.accounts.filter(a => !a.archived);
  const loan = byId(accounts, draft.target);
  const incoming = loan?.direction === 'Lent' || type.includes('receipt') || type === 'Income';
  const result = [];
  if (!locked && !edit) result.push(select('type', 'Entry type', types));
  if (type === 'Personal loan') result.push(select('direction', 'Direction', ['Borrowed', 'Lent']));
  result.push(amount('amount', 'Amount · BDT'));
  if (type === 'Personal loan') result.push(field('name', 'Nickname'));
  const categoryField = field('category', 'Category', 'category', named(state.categories.filter(c => c.type === type && (!c.archived || c.id === category))));
  if (type === 'Expense') {
    result.push(categoryField, accountField('account', 'Payment source', accounts.filter(a => isCash(a) || a.kind.includes('card'))));
  } else if (type === 'Transfer') {
    result.push(cashField(state, 'account', 'From'), cashField(state, 'to', 'To'));
  } else if (type === 'Income') {
    result.push(cashField(state, 'account', 'Receiving account'), categoryField);
  } else {
    if (type === 'Contribution' && !locked) result.push(accountField('target', 'Savings or investment', accounts.filter(a => a.kind === 'DPS' || isHolding(a))));
    if (type === 'Payment' && !locked) result.push(accountField('target', 'Agreement or card', accounts.filter(a => isLoan(a) || a.kind === 'Credit card')));
    if (type !== 'Capitalized charge') result.push(cashField(state, 'account', incoming || type === 'Personal loan' && draft.direction === 'Borrowed' ? 'Receiving account' : 'Funding account'));
  }
  result.push(date('date', 'Date'));
  if (['Payment', 'Maturity receipt'].includes(type)) result.push(amount('interest', 'Interest included · optional'), amount('fees', 'Fees included · optional'));
  if (type === 'Contribution' && isHolding(loan)) result.push(amount('units', 'Units purchased'));
  if (type === 'Personal loan') result.push(date('due', 'Due date · optional'), amount('expected', 'Planned principal payment · optional'));
  result.push(field('note', 'Note · optional', 'textarea'));
  if (type === 'Income' || type === 'Expense') {
    result.push(select('status', 'Status', ['Recorded', 'Planned']), select('repeat', 'Repeat · optional', ['None', 'Weekly', 'Monthly']));
    if (draft.repeat && draft.repeat !== 'None') result.push(date('repeatEnd', 'Repeat end date · optional'));
  }
  return result;
}

export function instrumentFields(state, draft, editing) {
  const { kind } = draft;
  const result = editing ? [] : [select('kind', 'Account type', kinds)];
  result.push(field('name', 'Nickname'));
  if (kind === 'Debit card') result.push(accountField('bank', 'Linked bank', cash(state).filter(account => account.kind === 'Bank')));
  else {
    if (!editing && isLoan(draft)) result.push(select('existing', 'Agreement status', ['Already in progress', 'New loan']));
    if (!editing && kind === 'FD') result.push(select('existing', 'Deposit status', ['Already in progress', 'New deposit']));
    const label = isLoan(draft) ? draft.existing === 'New loan' ? 'Principal' : 'Remaining principal'
      : kind === 'Credit card' ? 'Opening outstanding' : kind === 'FD' ? 'Principal held'
      : kind === 'DPS' ? 'Contributed so far' : isHolding(draft) ? 'Existing purchase cost' : 'Opening balance';
    result.push(amount('opening', label));
  }
  result.push(date('date', 'As-of or opening date'));
  if (kind.includes('card')) result.push(field('last4', 'Last four digits · optional'));
  if (kind === 'Credit card') result.push(amount('limit', 'Credit limit'), amount('statement', 'Unpaid statement balance'),
    field('closing', 'Statement closing day', 'number'), date('cycleStart', 'Statement start · optional'), date('due', 'Payment due date'),
    amount('available', 'Available credit override · optional'));
  if (['DPS', 'FD'].includes(kind)) {
    result.push(field('institution', 'Institution'), date('maturity', 'Maturity date'),
      cashField(state, 'funding', kind === 'DPS' ? 'Funding account' : 'Payout account'));
    if (kind === 'DPS') result.push(date('first', 'First scheduled installment'), amount('installment', 'Installment amount'),
      select('frequency', 'Frequency', ['Weekly', 'Monthly']));
    else result.push(select('timing', 'Payout timing', ['Upfront', 'Weekly', 'Monthly', 'At maturity']),
      amount('payout', 'Interest per payout'), amount('rate', 'Annual rate % · optional'));
    result.push(amount('expected', 'Expected maturity proceeds · optional'));
  }
  if (isLoan(draft)) {
    if (kind === 'Personal loan') result.push(select('direction', 'Direction', ['Borrowed', 'Lent']));
    else result.push(select('lender', 'Lender type', ['Bank', 'Other institution']));
    result.push(cashField(state, 'funding', 'Payment account'), date('due', 'Next due date · optional'),
      amount('expected', 'Single planned principal payment · optional'), amount('original', 'Original principal · optional'),
      amount('rate', 'Monthly rate % · optional'), field('count', 'Remaining installment count · optional', 'number'),
      select('scheduleMode', 'Calculation', ['Fixed payment', 'Fixed principal']), amount('payment', 'Payment or principal per installment · optional'),
      amount('fee', 'Fee per installment · optional'), field('manual', 'Lender schedule · date, principal, interest, fees per line', 'textarea'));
  }
  if (isHolding(draft)) result.push(amount('units', 'Opening units'), cashField(state, 'funding', 'Funding account'));
  return result;
}

export const extraFields = {
  price: [amount('price', 'Unit price · BDT'), date('date', 'Effective date')],
  emi: [amount('principal', 'Financed principal'), field('count', 'Installment count', 'number'),
    date('first', 'First due date'), amount('charges', 'Total interest and fees · enter 0 if none')],
  adjustment: [amount('balance', 'Counted balance'), date('date', 'Adjustment date'), field('note', 'Reason', 'textarea')],
  category: [field('name', 'Category name'), select('type', 'Category type', ['Expense', 'Income'])],
};

export function transactionAction(draft, edit, target) {
  if (edit) return 'Save changes';
  switch (draft.type) {
    case 'Payment': return target?.direction === 'Lent' ? 'Record receipt' : 'Record payment';
    case 'Contribution': return target?.kind === 'DPS' ? 'Record installment' : 'Record contribution';
    case 'Personal loan': return draft.direction === 'Lent' ? 'Record lending' : 'Record borrowing';
    case 'Interest receipt': return 'Record interest';
    case 'Capitalized charge': return 'Post EMI charges';
    case 'Maturity receipt': return 'Record maturity';
    default: return 'Save ' + draft.type.toLowerCase();
  }
}

