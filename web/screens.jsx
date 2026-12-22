import React, { useState } from 'react';
import { dateText, days, monthText, months, sum } from '../shared/money.js';
import { groups, groupOf, isCash, isLoan } from '../shared/demo.js';
import { balances, byId, description, effects, obligations, portfolio, posted } from '../shared/ledger.js';
import valley from '../shared/assets/lavender-valley.png';
import { reverseEntry } from '../shared/actions.js';
import { Amount, Button, Dialog, Empty, EntryRow, EventRow, Hero, Icon, Link, Metrics, More, Pill, Row, Section, Segments, useApp } from './ui.jsx';

const SLUGS = { 'Cash & banks': 'cash', Cards: 'cards', Savings: 'savings', Loans: 'loans', Investments: 'investments' };
export const groupIcons = { 'Cash & banks': 'bank', Cards: 'card', Savings: 'savings', Loans: 'loans', Investments: 'chart' };
export const accountRoute = account => '/' + (isCash(account) || account.kind === 'Debit card' ? 'accounts' : SLUGS[groupOf(account)]) + '/' + account.id;
const entryOrder = (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
export const windowItems = state => obligations(state, days(state.today, 29));
export const emptyUpcoming = 'Nothing due in the next 30 days';

export function Home() {
  const { state } = useApp();
  const summary = portfolio(state);
  const prior = portfolio(state, days(state.today.slice(0, 7) + '-01', -1));
  const compare = state.accounts.some(a => a.date < state.today.slice(0, 7) + '-01') && !prior.unknown.length && !summary.unknown.length;
  const events = windowItems(state);
  const future = events.filter(e => !e.incoming && e.date >= state.today);
  const receipts = events.filter(e => e.incoming && e.date >= state.today);
  const overdue = events.filter(e => !e.incoming && e.date < state.today).length;
  const recent = state.entries.filter(e => posted(e, state.today)).sort(entryOrder).slice(0, 5);
  const metrics = [
    { label: 'Available cash', value: summary.cash, icon: 'wallet', hint: 'Cash and bank balances', to: '/accounts?group=cash' },
    { label: 'Due in 30 days', value: sum(future, e => e.remain), icon: 'calendar', hint: future.length + (future.length === 1 ? ' payment scheduled' : ' payments scheduled'), to: '/upcoming' },
    { label: 'Net worth', value: summary.unknown.length ? null : summary.net, icon: 'chart', hint: compare ? '' : 'No comparison yet', to: '/insights?view=net' },
  ];
  return <>
    {state.accounts.length ? <section className="summary" aria-label="Financial overview">{metrics.map((metric, index) =>
      <Link key={metric.label} className={'metric metric-' + index} to={metric.to}>
        {index === 0 && <img className="balance-landscape" src={valley} alt="" width={1536} height={1024}/>}
        <div className="metric-top"><span className="metric-icon"><Icon name={metric.icon}/></span>
          <span className="metric-label">{metric.label}</span></div>
        <span className="metric-arrow"><Icon name="upRight" size={17}/></span>
        <Amount value={metric.value}/>
        <span className="metric-hint">{index === 2 && compare ? <><span className={summary.net >= prior.net ? 'positive' : 'danger-text'}><Amount value={summary.net - prior.net} signed/></span> vs {dateText(days(state.today.slice(0, 7) + '-01', -1)).split(' ').at(-1)}</> : metric.hint}</span>
      </Link>)}</section> : <Empty title="Add your first account" detail="Start with a cash wallet or a bank account." action="Add account" to="/accounts/new"/>}
    <div className="home-columns">
      <Section title="Recent activity" link="/activity" className="home-activity">
        <div className="panel">{recent.length ? recent.map((entry, index) => <EntryRow key={entry.id} entry={entry} className={index > 2 ? 'extra-activity' : ''}/>) :
          <Empty title="No transactions yet" to="/add" action="Add expense"/>}</div>
      </Section>
      <Section title="Upcoming" link="/upcoming" className="home-upcoming">
        <div className="panel">{overdue > 0 && <Row title={overdue + ' overdue · Review'} icon="bell" to="/upcoming"/>}
          {future.length ? future.slice(0, 3).map(event => <EventRow key={event.id} event={event}/>) : <Empty title={emptyUpcoming}/>}</div>
        {!!receipts.length && <div className="panel receipt-panel"><Row icon="downLeft" title="Expected back"
          sub={dateText(receipts[0].date) + (receipts.length > 1 ? ' · ' + receipts.length + ' receipts' : ' · ' + receipts[0].name)}
          value={sum(receipts, e => e.remain)} to="/upcoming?view=receipts"/></div>}
      </Section>
    </div>
  </>;
}

export function Upcoming() {
  const { state, query, go } = useApp();
  const incoming = query.get('view') === 'receipts';
  const events = windowItems(state).filter(event => !!event.incoming === incoming);
  const future = events.filter(e => e.date >= state.today);
  const past = events.filter(e => e.date < state.today);
  return <div className="stack">
    <Segments values={[[ 'pay', 'To pay' ], ['receipts', 'Expected back']]} value={incoming ? 'receipts' : 'pay'} label="Upcoming view"
      setValue={key => go('/upcoming?view=' + key, { replace: true })}/>
    <Hero icon="calendar" label={incoming ? 'Expected back' : 'Due in 30 days'} value={sum(future, e => e.remain)}
      note={dateText(state.today) + ' – ' + dateText(days(state.today, 29))}/>
    {!!past.length && <Section title="Overdue"><div className="panel"><Row title="Overdue total" value={sum(past, e => e.remain)}/>{past.map(event => <EventRow key={event.id} event={event}/>)}</div></Section>}
    <Section title="Next 30 days"><div className="panel">{future.length ? future.map(event => <EventRow key={event.id} event={event}/>) :
      <Empty title={incoming ? 'No receipts expected in the next 30 days' : emptyUpcoming}/>}</div></Section>
  </div>;
}

const blankFilters = { from: '', to: '', account: '', type: '', category: '' };
export function Activity() {
  const { state, query, activity, setActivity } = useApp();
  const { search, filter, period } = activity;
  const [draft, setDraft] = useState(null);
  const any = Object.values(filter).filter(Boolean).length;
  const routeFilter = Object.fromEntries([...query.entries()].filter(([key]) => key in blankFilters));
  const active = { ...filter, ...routeFilter };
  const shownPeriod = query.get('month') || period;
  const rows = state.entries.filter(entry => {
    const item = description(state, entry);
    const dateFits = active.from || active.to ? (!active.from || entry.date >= active.from) && (!active.to || entry.date <= active.to) :
      shownPeriod === 'all' || entry.date.startsWith(shownPeriod);
    return dateFits && (!active.account || [entry.account, entry.to, entry.target].includes(active.account)) &&
      (!active.type || entry.type === active.type) && (!active.category || entry.category === active.category) &&
      (!search || (item.title + ' ' + item.sub + ' ' + entry.type).toLowerCase().includes(search.toLowerCase()));
  }).sort(entryOrder);
  const dates = [...new Set(rows.map(e => e.date))];
  const set = patch => setActivity(previous => ({ ...previous, ...patch }));
  const clear = () => set({ filter: blankFilters, period: 'all', search: '' });
  const { go } = useApp();
  return <div className="stack">
    <div className="toolbar">
      <label className="search"><Icon name="search" size={18}/><input aria-label="Search transactions" placeholder="Search transactions" value={search}
        onChange={e => set({ search: e.target.value })}/></label>
      <select aria-label="Activity month" value={shownPeriod} onChange={e => { set({ period: e.target.value }); if (query.size) go('/activity', { replace: true }); }}>
        <option value="all">All dates</option>{[...new Set([0, -1, -2, 1, 2].map(i => months(state.today, i).slice(0, 7)).concat(state.entries.map(e => e.date.slice(0, 7))))].sort().reverse()
          .map(month => <option key={month} value={month}>{monthText(month)}</option>)}</select>
      <Button icon="filters" onClick={() => setDraft({ ...active })}>Filters{any + Object.keys(routeFilter).length ? ' (' + (any + Object.keys(routeFilter).length) + ')' : ''}</Button>
    </div>
    {(any > 0 || Object.keys(routeFilter).length > 0) && <div className="filter-summary"><span>{[active.from || active.to ? [active.from, active.to].filter(Boolean).map(date => dateText(date)).join(' – ') : '', active.type, byId(state.accounts, active.account)?.name, byId(state.categories, active.category)?.name].filter(Boolean).join(' · ')}</span>
      <Button onClick={() => { clear(); if (query.size) go('/activity', { replace: true }); }}>Clear all</Button></div>}
    {rows.length ? dates.map(date => <Section title={dateText(date, true)} key={date}>
      <div className="panel">{rows.filter(entry => entry.date === date).map(entry => <EntryRow key={entry.id} entry={entry}/>)}</div>
    </Section>) : <Empty title={state.entries.length ? 'No matches' : 'No transactions yet'}
      action={state.entries.length ? 'Clear filters' : 'Add expense'} to={!state.entries.length ? '/add' : undefined}
      onClick={() => { clear(); if (query.size) go('/activity', { replace: true }); }}/>}
    {draft && <Dialog title="Filter activity" close={() => setDraft(null)}>
      <form className="fields" onSubmit={event => { event.preventDefault(); set({ filter: draft }); setDraft(null); if (query.size) go('/activity', { replace: true }); }}>
        {['from', 'to'].map(key => <label key={key}>{key === 'from' ? 'From date' : 'To date'}<input type="date" value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })}/></label>)}
        {[['account', 'Account', state.accounts], ['type', 'Entry type', [...new Set(state.entries.map(e => e.type))].map(type => ({ id: type, name: type }))],
          ['category', 'Category', state.categories]].map(([key, label, options]) => <label key={key}>{label}<select value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })}>
            <option value="">All</option>{options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>)}
        <div className="actions"><Button onClick={() => setDraft({ ...blankFilters })}>Clear all</Button><button className="button primary" type="submit">Apply filters</button></div>
      </form>
    </Dialog>}
  </div>;
}

export function ActivityRecord({ id }) {
  const { state, setState, notify, prefs, draftGo } = useApp();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const entry = byId(state.entries, id);
  if (!entry) return <Empty title="Record unavailable" to="/activity" action="Back to activity"/>;
  const item = description(state, entry);
  const total = balances(state);
  const plan = state.emis.find(e => e.entry === entry.id);
  const card = byId(state.accounts, entry.account)?.kind === 'Credit card';
  const canEdit = !entry.reversed && !['Open loan', 'Adjustment'].includes(entry.type);
  const changes = effects(state, entry);
  return <div className="stack">
    <Hero label={item.title} value={item.amount} icon={item.icon} note={item.sub}>
      <Pill type={entry.reversed ? 'overdue' : ''}>{entry.reversed ? 'Reversed' : entry.planned ? 'Planned' : 'Recorded'}</Pill>
    </Hero>
    <div className="actions">
      {canEdit && <Button to={'/activity/' + id + '/edit'} icon="receipt" kind="primary">Edit</Button>}
      {entry.planned && !entry.reversed && <Button onClick={() => draftGo('/activity/' + id + '/edit', { status: 'Recorded', date: state.today })}>Record now</Button>}
      {card && !entry.planned && !entry.reversed && !plan && <Button to={'/activity/' + id + '/emi'}>Convert to EMI</Button>}
      {plan && <Button to={'/cards/' + plan.account + '?plan=' + plan.id}>View EMI plan</Button>}
      {!entry.reversed && <More><button type="button" onClick={() => { setError(''); setConfirm(true); }}>Reverse entry</button></More>}
    </div>
    <Section title="Details"><div className="panel">
      <Row title="Date" tail={dateText(entry.date, true)}/><Row title="Type" tail={entry.type}/>
      <Row title="Account" tail={item.sub || '—'}/>
      {entry.category && <Row title="Category" tail={byId(state.categories, entry.category)?.name}/>}
      {entry.target && <Row title="Related account" to={accountRoute(byId(state.accounts, entry.target))} tail={byId(state.accounts, entry.target)?.name}/>}
      {entry.interest > 0 && <Row title="Interest" value={entry.interest}/>}
      {entry.fees > 0 && <Row title="Fees" value={entry.fees}/>}
      {entry.note && <Row title="Note" sub={entry.note}/>}
      {entry.reversed && <Row title="Reversed on" tail={dateText(entry.reversedOn, true)}/>}
    </div></Section>
    {confirm && <Dialog title="Reverse entry" close={() => setConfirm(false)}>
      <p>{item.title} will stay in Activity as a reversed record.</p>
      {!entry.planned && <div className="panel">{Object.entries(changes).map(([key, amount]) =>
        <Row key={key} title={byId(state.accounts, key)?.name} value={total[key] - amount} tail="After reversal"/>)}</div>}
      {error && <p className="error" role="alert">{prefs.hidden ? 'The linked balances prevent this reversal.' : error}</p>}
      <div className="actions"><Button onClick={() => setConfirm(false)}>Cancel</Button><Button kind="danger" onClick={() => {
        try { setState(reverseEntry(state, id)); setConfirm(false); notify('Entry reversed'); } catch (failure) { setError(failure.message); }
      }}>Reverse entry</Button></div>
    </Dialog>}
  </div>;
}

export function Accounts() {
  const { state, query } = useApp();
  const summary = portfolio(state);
  const key = query.get('group');
  const current = Object.keys(groups).find(group => SLUGS[group] === key);
  const items = state.accounts.filter(a => !a.archived);
  const values = [summary.cash, summary.cards, summary.savings, summary.loans, summary.unknown.length ? null : summary.investments];
  return <div className="stack">
    <div className="actions"><Button kind="primary" to="/accounts/new" icon="plus">Add account</Button></div>
    {current ? <Section title={current}><div className="panel">{items.filter(a => groupOf(a) === current).length ?
      items.filter(a => groupOf(a) === current).map(a => <AccountRow key={a.id} account={a}/>) :
      <Empty title="No accounts in this group" action="Add account" to="/accounts/new"/>}</div></Section> :
      <div className="panel">{Object.keys(groups).map((group, index) => {
        const count = items.filter(a => groupOf(a) === group).length;
        return <Row key={group} icon={groupIcons[group]} title={group} sub={count + (count === 1 ? ' account' : ' accounts')}
          to={group === 'Loans' ? '/loans' : '/accounts?group=' + SLUGS[group]} value={values[index]}
          tail={['Available cash', 'Credit owed', 'Savings held', <span>I owe · Owed to me <Amount value={summary.receivable}/></span>, 'Market value'][index]}/>;
      })}</div>}
  </div>;
}

export function AccountRow({ account, selected }) {
  const { state } = useApp();
  const summary = portfolio(state);
  const value = account.kind === 'Debit card' ? undefined : summary.holdings[account.id] ? summary.holdings[account.id].market : summary.totals[account.id];
  return <Row icon={groupIcons[groupOf(account)]} title={account.name} sub={account.kind + (account.last4 ? ' · •••• ' + account.last4 : '')}
    value={value} to={accountRoute(account)} className={selected ? 'selected-record' : ''}/>;
}

export function Loans() {
  const { state, query, go } = useApp();
  const [settled, setSettled] = useState(false);
  const direction = query.get('view') === 'lent' ? 'Lent' : 'Borrowed';
  const summary = portfolio(state);
  const data = state.accounts.filter(a => isLoan(a) && !a.archived && a.direction === direction && (settled || summary.totals[a.id] > 0));
  return <div className="stack">
    <Segments label="Loan direction" values={[[ 'Borrowed', 'I owe' ], ['Lent', 'Owed to me']]} value={direction}
      setValue={key => go('/loans?view=' + key.toLowerCase(), { replace: true })}/>
    <Hero icon="loans" label={direction === 'Borrowed' ? 'I owe' : 'Owed to me'} value={direction === 'Borrowed' ? summary.loans : summary.receivable}>
      <Button to={'/accounts/new?kind=Personal+loan&direction=' + direction} icon="plus" kind="primary">Add loan</Button></Hero>
    <label className="toggle"><input type="checkbox" checked={settled} onChange={e => setSettled(e.target.checked)}/> Show settled</label>
    {data.length ? ['Personal loan', 'Institutional loan'].map(kind => data.some(a => a.kind === kind) && <Section title={kind === 'Personal loan' ? 'Personal loans' : 'Institutional loans'} key={kind}>
      <div className="panel">{data.filter(a => a.kind === kind).map(a => <Row key={a.id} to={accountRoute(a)} icon="loans" title={a.name}
        sub={dateText(a.due)} value={summary.totals[a.id]} status={!summary.totals[a.id] ? 'Settled' : a.due && a.due < state.today ? 'Overdue' : ''}/>)}</div>
    </Section>) : <Empty title="No open agreements" detail="Borrowing and lending appear in separate lists."/>}
  </div>;
}

