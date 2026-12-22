import React, { useEffect, useMemo, useRef, useState } from 'react';
import { balances, byId, effects, emiSchedule, obligations, portfolio } from '../shared/ledger.js';
import { decimal, dateText, id, major, months } from '../shared/money.js';
import { instrumentDraft, saveAdjustment, saveCategory, saveEmi, saveInstrument, savePrice, saveTransaction, transactionDraft } from '../shared/actions.js';
import { extraFields, instrumentFields, transactionAction, transactionFields } from '../shared/forms.js';
import { amountUnit, editorSections, isTypePicker, optionPresentation } from '../shared/editor-presentation.js';
import { Amount, Button, Dialog, Empty, Icon, Metrics, Row, Section, useApp } from './ui.jsx';
import { accountRoute } from './screens.jsx';

function Field({ meta, draft, update, categoryAction }) {
  const { key, label, input, options } = meta;
  const [invalid, setInvalid] = useState(false);
  const controlId = 'field-' + key;
  const props = {
    id: controlId, value: draft[key] ?? '',
    onChange: event => { setInvalid(false); update(key, event.target.value); },
    onBlur: event => setInvalid(!event.target.validity.valid),
    'aria-invalid': invalid || undefined, 'aria-describedby': invalid ? controlId + '-error' : undefined,
  };
  if (options && isTypePicker(key)) return <fieldset className="editor-choices" data-field={key}>
    <legend>{label}</legend>
    <div className="choice-grid">{options.map(option => {
      const [icon, tone] = optionPresentation(option.value);
      return <label className="editor-choice" data-tone={tone} key={option.value}>
        <input type="radio" name={controlId} value={option.value} checked={draft[key] === option.value}
          onChange={() => update(key, option.value)}/>
        <span className="choice-icon"><Icon name={icon} size={18}/></span>
        <span>{option.label}</span>
        <span className="choice-check"><Icon name="check" size={14}/></span>
      </label>;
    })}</div>
  </fieldset>;
  const unit = amountUnit(meta);
  return <div className="field" data-input={input}>
    <div className="field-label"><label htmlFor={controlId}>{label}</label>
      {input === 'category' && <button className="text-button" type="button" onClick={categoryAction}>New category</button>}</div>
    <div className={'field-control' + (unit ? ' has-unit' : '') + (options ? ' has-chevron' : '')}>
    {unit && <span className="field-unit" aria-hidden="true">{unit}</span>}
    {options ? <select {...props}><option value="">Choose…</option>{options.map(option =>
      <option key={option.value} value={option.value}>{option.label}</option>)}</select> :
      input === 'textarea' ? <textarea {...props} rows={key === 'manual' ? 4 : 2} maxLength={key === 'manual' ? 16000 : 240}/> :
      <input {...props} type={input === 'date' ? 'date' : 'text'} inputMode={input === 'amount' ? 'decimal' : input === 'number' ? 'numeric' : undefined}
        pattern={input === 'amount' ? '-?[0-9]+(\.[0-9]+)?' : input === 'number' ? '[0-9]+' : undefined}
        maxLength={key === 'last4' ? 4 : ['amount', 'number'].includes(input) ? 18 : 100}
        placeholder={input === 'amount' ? '0.00' : undefined} />}
    {options && <Icon name="down" size={17} className="field-chevron"/>}
    </div>
    {invalid && <small id={controlId + '-error'} className="danger-text">Check the format of this field.</small>}
  </div>;
}

export function CategoryDialog({ edit, type, close, selected }) {
  const { state, setState, notify } = useApp();
  const [draft, setDraft] = useState(edit || { type, name: '' });
  const [error, setError] = useState('');
  const archived = state.categories.find(c => c.archived && c.type === draft.type && c.name.toLowerCase() === draft.name.trim().toLowerCase());
  function submit(restore = false) {
    try {
      const result = saveCategory(state, { ...draft, restore }, edit?.id);
      setState(result.state); notify(restore ? 'Category restored' : 'Category saved');
      selected?.(result.id);
      close();
    } catch (failure) { setError(failure.message); }
  }
  return <Dialog title={edit ? 'Rename category' : 'New category'} close={close}>
    <form className="fields" onSubmit={event => { event.preventDefault(); event.stopPropagation(); submit(); }}>
      {extraFields.category.filter(meta => !type || meta.key !== 'type').map(meta =>
        <Field key={meta.key} meta={meta} draft={draft} update={(key, value) => { setError(''); setDraft({ ...draft, [key]: value }); }}/>)}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions"><Button onClick={close}>Cancel</Button>
        {archived ? <Button kind="primary" onClick={() => submit(true)}>Restore category</Button> : <button className="button primary">Save category</button>}</div>
    </form>
  </Dialog>;
}

export function Editor({ mode, keyId }) {
  const { state, setState, prefs, setPrefs, go, back, notify, query, intent, setDirty } = useApp();
  const entry = ['transaction', 'emi'].includes(mode) ? byId(state.entries, keyId) : undefined;
  const account = !['transaction', 'emi'].includes(mode) ? byId(state.accounts, keyId) : undefined;
  const [recordId] = useState(() => id());
  const [draft, setDraft] = useState(() => {
    if (mode === 'transaction') return transactionDraft(entry, state.today, { direction: 'Borrowed', ...intent?.patch, ...(query.get('status') ? { status: query.get('status') } : {}) });
    if (mode === 'instrument') return { ...instrumentDraft(account, state.today, query.get('kind') || 'Bank'),
      ...(query.has('direction') ? { direction: query.get('direction') } : {}) };
    if (mode === 'price') return { date: state.today, price: '' };
    if (mode === 'emi') return { principal: major(entry?.amount), first: months(state.today, 1), count: '3', charges: '' };
    return { date: state.today, note: '', balance: '' };
  });
  const start = useRef(JSON.stringify(draft));
  const [error, setError] = useState('');
  const [category, setCategory] = useState(false);
  const [changeType, setChangeType] = useState('');
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const errorRef = useRef(null);
  const edit = !!entry && mode === 'transaction';
  const target = byId(state.accounts, draft.target);
  const dirty = start.current !== JSON.stringify(draft);
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty, setDirty]);
  const fields = mode === 'transaction' ? transactionFields(state, draft, { edit, locked: !!intent?.target }) :
    mode === 'instrument' ? instrumentFields(state, draft, !!account) : extraFields[mode];

  function applyDraft() {
    if (mode === 'transaction') return saveTransaction(state, draft, entry?.id || recordId);
    if (mode === 'instrument') return saveInstrument(state, draft, account?.id || recordId, recordId + '-opening');
    if (mode === 'price') return { state: savePrice(state, keyId, draft), id: keyId };
    if (mode === 'emi') return saveEmi(state, keyId, draft, recordId);
    return saveAdjustment(state, keyId, draft.balance, draft.date, draft.note, recordId);
  }

  const preview = useMemo(() => {
    try { return applyDraft(); } catch { return null; }
  }, [state, draft, keyId, mode]);
  const planned = mode === 'transaction' && (draft.date > state.today || draft.status === 'Planned');
  const before = useMemo(() => portfolio(state), [state]);
  const after = preview ? portfolio(preview.state) : null;
  const changed = after ? Object.entries(after.totals).filter(([key, value]) => before.totals[key] !== value) : [];
  const action = mode === 'transaction' ? transactionAction(draft, edit, target) :
    mode === 'instrument' ? account ? 'Save changes' : 'Add account' : { emi: 'Confirm plan', price: 'Save price', adjustment: 'Record adjustment' }[mode];
  const selectType = type => setDraft(previous => ({ type, date: previous.date, amount: previous.amount, note: previous.note,
    status: 'Recorded', direction: 'Borrowed', account: ['Expense', 'Income', 'Transfer'].includes(type) ? previous.account : '' }));
  const update = (key, value) => {
    setError('');
    if (key === 'type' && value !== draft.type) {
      if (draft.category || draft.target || draft.to || draft.interest || draft.repeat) setChangeType(value);
      else selectType(value);
      return;
    }
    setDraft(previous => ({ ...previous, [key]: value }));
  };

  function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    try {
      const result = applyDraft();
      setState(result.state);
      setDirty(false);
      notify(edit || account && mode === 'instrument' ? 'Changes saved' : mode === 'emi' ? 'EMI plan confirmed' :
        mode === 'price' ? 'Price updated' : mode === 'instrument' ? 'Account added' : planned ? 'Planned entry saved' : 'Entry recorded');
      if (mode === 'price') go('/investments/' + keyId, { replace: true, force: true });
      else if (mode === 'emi') go('/cards/' + entry.account + '?plan=' + result.id, { replace: true, force: true });
      else if (mode === 'instrument' || draft.type === 'Personal loan') go(accountRoute(byId(result.state.accounts, result.id)), { replace: true, force: true });
      else if (intent?.target && mode === 'transaction') go(accountRoute(byId(result.state.accounts, intent.target)) + '?entry=' + result.id, { replace: true, force: true });
      else go('/activity/' + result.id, { replace: true, force: true });
    } catch (failure) {
      setError(failure.message);
      lock.current = false;
      setSaving(false);
      requestAnimationFrame(() => errorRef.current?.focus());
    }
  }

  if (keyId && !entry && !account) return <Empty title="Record unavailable" action="Go back" onClick={back}/>;
  if (prefs.hidden) return <Empty title="Amounts are hidden" detail="Reveal amounts to enter financial values and review their balance impact."
    action="Reveal amounts" onClick={() => setPrefs(p => ({ ...p, hidden: false }))}/>;

  const savedPlan = mode === 'emi' && preview ? byId(preview.state.emis, recordId) : null;
  const previousDate = mode === 'instrument' && account?.maturity && account.maturity !== draft.maturity;
  const repeatDate = draft.repeat && draft.repeat !== 'None' && preview ? months(draft.date, 1) : null;
  return <form className="editor fields" onSubmit={submit}>
    {mode === 'transaction' && target && <p className="editor-context">{target.name} {target.direction ? '· ' + (target.direction === 'Lent' ? 'Owed to me' : 'I owe') : ''}</p>}
    {editorSections(fields, mode, draft).map(group => <div key={group.title || group.presentation || 'details'}
      className={'editor-section ' + group.presentation}>
      {group.title && <h2><span className="editor-section-icon"><Icon name={group.icon} size={16}/></span>{group.title}</h2>}
      {group.fields.map(meta => <Field key={meta.key} meta={meta} draft={draft} update={update} categoryAction={() => setCategory(true)}/>)}
    </div>)}
    {mode === 'transaction' && planned && <p className="info"><Icon name="calendar" size={18}/> Planned entries affect balances when recorded.</p>}
    {repeatDate && <p className="info"><Icon name="calendar" size={18}/> Next occurrence {dateText(draft.repeat === 'Weekly' ? new Date(Date.parse(draft.date) + 604800000).toISOString().slice(0, 10) : repeatDate, true)}.</p>}
    {!!changed.length && <Section title="Balance preview" className="editor-preview"><div className="panel">{changed.map(([key, value]) =>
      <Row key={key} title={byId(preview.state.accounts, key)?.name} value={value}
        tail={<>Before <Amount value={before.totals[key] ?? 0}/></>}/>)}</div></Section>}
    {draft.type === 'Payment' && preview && target && <Metrics items={[{ label: 'Outstanding', value: before.totals[target.id] },
      { label: 'Principal applied', value: (decimal(draft.amount) || 0) - (decimal(draft.interest) || 0) - (decimal(draft.fees) || 0) },
      { label: 'Remaining', value: after.totals[target.id] }]}/>}
    {mode === 'price' && preview && <Metrics items={[{ label: 'Previous valuation', value: before.holdings[keyId].market },
      { label: 'Revised valuation', value: after.holdings[keyId].market }]}/>}
    {previousDate && <p className="info">Previous maturity {dateText(account.maturity, true)}. {preview ? 'Revised maturity ' + dateText(draft.maturity, true) + '. Confirmed receipts stay in history.' : 'Enter valid revised terms to preview the change.'}</p>}
    {previousDate && preview && <Metrics items={[
      { label: 'Next scheduled amount before', value: obligations(state, months(state.today, 24)).find(e => e.target === account.id)?.remain ?? null },
      { label: 'Next scheduled amount after', value: obligations(preview.state, months(state.today, 24)).find(e => e.target === account.id)?.remain ?? null }
    ]}/>}
    {savedPlan && <Section title="Installment preview"><div className="panel">{emiSchedule(savedPlan).map(row =>
      <Row key={row.date} title={dateText(row.date, true)} value={row.total}
        sub={<><Amount value={row.principal}/> principal · <Amount value={row.charges}/> charges</>}/>)}</div></Section>}
    {error && <p ref={errorRef} tabIndex={-1} role="alert" className="error">{error}</p>}
    <div className="editor-footer"><Button onClick={back}>Cancel</Button><button className="button primary" type="submit" disabled={saving}>{!saving && <Icon name="check" size={17}/>} {saving ? 'Saving…' : action}</button></div>
    {category && <CategoryDialog type={draft.type} close={() => setCategory(false)} selected={key => update('category', key)}/>}
    {changeType && <Dialog title="Change entry type?" close={() => setChangeType('')}>
      <p>Changing type clears fields specific to {draft.type.toLowerCase()}.</p>
      <div className="actions"><Button onClick={() => setChangeType('')}>Keep editing</Button>
        <Button kind="primary" onClick={() => { selectType(changeType); setChangeType(''); }}>Change type</Button></div></Dialog>}
  </form>;
}

