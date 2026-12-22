const options = {
  Cash: ['cash', 'mint'], Bank: ['bank', 'violet'], 'Debit card': ['card', 'blue'], 'Credit card': ['card', 'peach'],
  DPS: ['savings', 'mint'], FD: ['lock', 'blue'], 'Personal loan': ['loans', 'violet'],
  'Institutional loan': ['bank', 'peach'], Stock: ['chart', 'blue'], SIP: ['chart', 'mint'],
  Expense: ['receipt', 'peach'], Income: ['downLeft', 'mint'], Transfer: ['transfer', 'blue'],
  Payment: ['card', 'violet'], Contribution: ['savings', 'mint'],
};

export const optionPresentation = value => options[value] || ['wallet', 'violet'];
export const isTypePicker = key => key === 'kind' || key === 'type';
export function amountUnit({ input, key }) {
  if (input !== 'amount' || key === 'units') return '';
  return key === 'rate' ? '%' : '৳';
}

export function editorSections(fields, mode, draft) {
  const remaining = [...fields];
  const sections = [];
  const add = (title, icon, items, presentation = '') => {
    if (items.length) sections.push({ title, icon, fields: items, presentation });
  };
  if (remaining.length && isTypePicker(remaining[0].key)) add('', '', remaining.splice(0, 1), 'choices');
  if (mode === 'instrument') {
    const date = remaining.findIndex(field => field.key === 'date');
    add('Account details', 'wallet', remaining.splice(0, date + 1));
    const title = {
      'Debit card': 'Card details', 'Credit card': 'Statement & billing',
      DPS: 'Savings terms', FD: 'Savings terms', 'Personal loan': 'Loan terms',
      'Institutional loan': 'Loan terms', Stock: 'Holding details', SIP: 'Holding details',
    }[draft.kind];
    add(title, 'calendar', remaining);
  } else if (mode === 'transaction') {
    const amount = remaining.findIndex(field => field.key === 'amount');
    add('', '', remaining.splice(0, amount + 1), 'amount');
    const note = remaining.findIndex(field => field.key === 'note');
    add('Entry details', 'receipt', remaining.splice(0, note < 0 ? remaining.length : note));
    add('Notes & scheduling', 'calendar', remaining);
  } else {
    add('', '', remaining);
  }
  return sections;
}

