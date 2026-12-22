import React, { useState } from 'react';
import { dateText, major, months, sum } from '../shared/money.js';
import { groupOf, isCash, isHolding, isLoan } from '../shared/demo.js';
import { balanceAfter, byId, emiDetails, flow, scheduledLoan, obligations, plansFor, portfolio, posted } from '../shared/ledger.js';
import { archiveAccount, paymentDraft } from '../shared/actions.js';
import { Amount, Button, Dialog, Empty, EntryRow, Hero, Metrics, More, Pill, Row, Section, useApp } from './ui.jsx';
import { accountRoute, groupIcons } from './screens.jsx';

function History({ rows, title = 'Activity', all, children }) {
  return <Section title={title} link={all}><div className="panel">
    {rows.length ? rows.map(entry => <React.Fragment key={entry.id}><EntryRow entry={entry}/>{children?.(entry)}</React.Fragment>) : <Empty title="No entries yet"/>}
  </div></Section>;
}
function Schedule({ rows, render, title = 'Schedule' }) {
  return rows.length ? <Section title={title}><div className="panel">{rows.map((row, index) => <details className="schedule-row" key={row.id || row.date}>
    <summary><span>{dateText(row.date, true)} {row.status && <Pill type={row.status === 'Overdue' ? 'overdue' : ''}>{row.status}</Pill>}</span>
      <Amount value={row.remain ?? row.total ?? row.amount}/></summary>
    <div className="schedule-content">{render(row, index)}</div>
  </details>)}</div></Section> : null;
}

export function AccountDetail({ id }) {
  const { state, setState, query, draftGo, notify, go, prefs } = useApp();
  const [archive, setArchive] = useState(false);
  const [error, setError] = useState('');
  const account = byId(state.accounts, id);
  if (!account) return <Empty title="Record unavailable" to="/accounts" action="Back to accounts"/>;
  const summary = portfolio(state), total = summary.totals[id], holding = summary.holdings[id];
  const entries = state.entries.filter(e => [e.account, e.to, e.target].includes(id) ||
    isCash(account) && byId(state.accounts, e.account)?.bank === id).sort((a, b) => b.date.localeCompare(a.date));
  const history = entries.filter(e => posted(e, state.today));
  const events = obligations(state, months(state.today, 18), true).filter(event => event.target === id);
  const next = events.find(e => e.id === query.get('event') && e.remain) || events.find(e => e.remain);
  const record = (event, patch = {}) => draftGo('/add', { ...paymentDraft(event, state.today), ...patch }, { target: id });
  const quick = (type, patch = {}) => draftGo('/add', { type, target: id, account: account.funding || '', ...patch }, { target: id });
  const edit = accountRoute(account) + '/edit';
  const secondary = <More>
    <Button to={edit}>Edit {['DPS', 'FD'].includes(account.kind) ? 'terms' : 'details'}</Button>
    {isCash(account) && <Button to={'/accounts/' + id + '/adjust'}>Adjust balance</Button>}
    {!account.archived && <button type="button" onClick={() => { setError(''); setArchive(true); }}>Archive</button>}
  </More>;
  let content;
  if (isCash(account)) {
    const linked = state.accounts.filter(a => a.bank === id && !a.archived);
    content = <>
      <Hero label="Current balance" value={total} note={'As of ' + dateText(state.today, true)} icon="bank"/>
      <div className="actions"><Button icon="plus" kind="primary" onClick={() => draftGo('/add', { account: id })}>Add transaction</Button>{secondary}</div>
      {!!linked.length && <Section title="Linked debit cards"><div className="panel">{linked.map(card =>
        <Row key={card.id} icon="card" title={card.name} sub={card.last4 ? '•••• ' + card.last4 : 'Linked debit card'} to={'/activity?account=' + card.id}/>)}</div></Section>}
      <History rows={entries.slice(0, 8)} title="Recent activity" all={'/activity?account=' + id}/>
    </>;
  } else if (account.kind === 'Debit card') {
    const bank = byId(state.accounts, account.bank);
    content = <>
      <Hero label="Linked bank balance" value={summary.totals[account.bank]} icon="card" note={bank?.name}/>
      <div className="actions"><Button to={'/activity?account=' + id} kind="primary">View card activity</Button>{bank && <Button to={accountRoute(bank)}>Open bank account</Button>}{secondary}</div>
      <History rows={entries}/>
    </>;
  } else if (account.kind === 'Credit card') {
    const available = account.available ?? Math.max(0, account.limit - total);
    const usage = total / account.limit;
    const plans = plansFor(state, id);
    const selected = query.get('plan');
    const statementRows = history.filter(e => e.type === 'Expense' && (!account.cycleStart || e.date >= account.cycleStart) &&
      (!next || e.date <= next.date));
    content = <>
      <Hero label="Due this cycle" value={next?.remain || 0} note={next ? 'Due ' + dateText(next.date, true) : 'No unpaid statement'} icon="card"/>
      <Metrics items={[{ label: 'Total owed', value: total }, { label: 'Credit limit', value: account.limit },
        { label: account.available == null ? 'Estimated available credit' : 'Corrected available credit', value: available }]}/>
      {!prefs.hidden && <div className="panel usage"><div><span>Credit usage</span><strong>{Math.round(usage * 100)}%</strong></div>
        <progress aria-label="Credit usage" value={Math.min(1, usage)} max={1}/>
        {usage > 1 && <span className="danger-text">Over limit by <Amount value={total - account.limit}/></span>}</div>}
      <div className="actions">{next ? <Button kind="primary" onClick={() => record(next)}>Record payment</Button> : total > 0 &&
        <Button kind="primary" onClick={() => quick('Payment')}>Record payment</Button>}
        {next?.fees > 0 && <Button onClick={() => quick('Capitalized charge', { amount: major(next.fees), event: next.id })}>Post EMI charges</Button>}{secondary}</div>
      <Section title="Statement"><div className="panel">
        <Row title="Statement closing day" tail={'Day ' + account.closing + ' of the month'}/>
        {account.cycleStart && <Row title="Cycle starts" tail={dateText(account.cycleStart, true)}/>}
        {next?.parts?.map(part => <Row key={part.id} title={part.name + ' · EMI'} value={part.total}/>)}
        {statementRows.map(entry => <EntryRow key={entry.id} entry={entry}/>)}
        {history.filter(e => ['Payment', 'Capitalized charge'].includes(e.type)).map(entry => <EntryRow key={entry.id} entry={entry}/>)}
        <Row title="Remaining statement amount" value={next?.remain || 0}/>
      </div></Section>
      <Section title="EMI plans"><div className="panel">{plans.length ? plans.map(plan => {
        const rows = emiDetails(state, plan);
        return <details key={plan.id} className="schedule-row" open={selected === plan.id || undefined}>
          <summary><span>{plan.name}<small>{rows.filter(r => !r.remaining).length} of {rows.length} paid</small></span>
            <Amount value={sum(rows, r => r.principalRemaining)}/></summary>
          <div className="schedule-content">{rows.map(row => <Row key={row.id} title={dateText(row.date, true)}
            sub={row.remaining ? 'Principal and charges' : 'Paid'} value={row.total}/>)}
            <Metrics items={[{ label: 'Financed principal', value: plan.principal }, { label: 'Total charges', value: plan.charges }]}/></div>
        </details>;
      }) : <Empty title="No installment plans" detail="Open a posted purchase to convert it to EMI."/>}</div></Section>
      <Schedule rows={events} title="Bills" render={row => <>{row.parts?.map(part => <Row key={part.id} title={part.name} value={part.total}/>)}
        {row.remain > 0 && <Button onClick={() => record(row)}>Record payment</Button>}</>}/>
    </>;
  } else if (account.kind === 'DPS' || account.kind === 'FD') {
    const dps = account.kind === 'DPS';
    const interest = sum(history.filter(e => e.target === id), e => flow(state, e).income);
    content = <>
      <Hero label={dps ? 'Contributed so far' : 'Principal held'} value={total} icon="savings" note={'Matures ' + dateText(account.maturity, true)}/>
      <Metrics items={[{ label: 'Expected maturity proceeds', value: account.expected ?? null },
        dps ? { label: 'Next installment', value: next?.remain ?? null, note: next ? dateText(next.date) : 'No pending installment' } :
          { label: 'Interest received', value: interest, note: account.timing + ' payout' }]}/>
      <div className="actions">{next ? <Button kind="primary" onClick={() => record(next)}>{dps ? 'Record installment' : next.type === 'Maturity receipt' ? 'Record maturity' : 'Record interest'}</Button> :
        dps && <Button kind="primary" onClick={() => quick('Contribution')}>Record contribution</Button>}{secondary}</div>
      <Schedule rows={events} render={row => <><Row title={row.label} value={row.amount}/>{row.paid > 0 && <Row title="Confirmed" value={row.paid}/>}
        {row.remain > 0 && <Button onClick={() => record(row)}>{dps ? 'Record installment' : 'Record receipt'}</Button>}</>}/>
      <History rows={entries} title={dps ? 'Contribution history' : 'Deposit and payout history'}/>
    </>;
  } else if (isLoan(account)) {
    const lent = account.direction === 'Lent';
    const institutional = account.kind === 'Institutional loan';
    const payments = history.filter(e => e.type === 'Payment');
    const principalPaid = sum(payments, e => e.amount - (e.interest || 0) - (e.fees || 0));
    const schedule = scheduledLoan(state, account);
    const peak = Math.max(1, ...schedule.rows.map(row => row.total));
    content = <>
      <Hero label={institutional ? 'Interest left to pay' : lent ? account.name + ' owes me' : 'I owe ' + account.name}
        value={institutional ? schedule.interest ?? null : total} note={schedule.payoff ? 'Expected payoff ' + dateText(schedule.payoff, true) : dateText(account.due)} icon="loans">
        {!total && !schedule.total && <Pill type="success">{payments[0] ? 'Settled · ' + dateText(payments[0].date) : 'Settled'}</Pill>}
      </Hero>
      <Metrics items={institutional ? [{ label: 'Remaining principal', value: total }, { label: 'Future fees', value: schedule.fees ?? null },
        { label: 'Total remaining payments', value: schedule.total ?? null }, { label: 'Interest already paid', value: account.existing ? null : sum(payments, e => e.interest || 0) }] :
        [{ label: 'Principal repaid', value: principalPaid }, { label: lent ? 'Interest received' : 'Interest paid', value: sum(payments, e => e.interest || 0) }]}/>
      <div className="actions">{(total > 0 || schedule.total > 0) && <Button kind="primary" onClick={() => next ? record(next) : quick('Payment')}>
        {lent ? 'Record payment I received' : 'Record payment I made'}</Button>}{secondary}</div>
      {institutional && schedule.problem && <Empty title="Estimate unavailable" detail={schedule.problem} to={edit} action="Add loan terms"/>}
      <Schedule rows={schedule.rows} title="Remaining payments" render={row => <>
        {!prefs.hidden && <div aria-hidden="true" className="stacked-bar"><i style={{ width: 100 * row.principal / peak + '%' }}/><i style={{ width: 100 * row.interest / peak + '%' }}/></div>}
        <Metrics items={[{ label: 'Opening', value: row.opening }, { label: 'Principal', value: row.principal },
          { label: 'Interest', value: row.interest }, { label: 'Fees', value: row.fees }, { label: 'Closing', value: row.closing }]}/>
      </>}/>
      <History rows={entries} title="Payment history">{entry => !entry.planned && !entry.reversed && entry.type === 'Payment' &&
        <div className="after-payment">Principal after payment <Amount value={balanceAfter(state, entry, id)}/></div>}</History>
    </>;
  } else if (isHolding(account)) {
    content = <>
      <Hero label="Market value" value={holding.market} note={holding.price ? 'Price as of ' + dateText(holding.price.date, true) : 'Price needed'} icon="chart"/>
      <Metrics items={[{ label: 'Purchase cost', value: holding.cost }, { label: 'Latest unit price', value: holding.price?.value ?? null },
        { label: 'Unrealized change', value: holding.gain, signed: true }]}/>
      <div className="panel"><Row title="Units held" tail={prefs.hidden ? '••••••' : Intl.NumberFormat('en', { maximumFractionDigits: 6 }).format(holding.quantity / 1000000)}/></div>
      <div className="actions"><Button kind="primary" to={'/investments/' + id + '/price'}>Update price</Button>
        <Button onClick={() => quick('Contribution')}>{account.kind === 'SIP' ? 'Record contribution' : 'Record purchase'}</Button>{secondary}</div>
      <History rows={entries} title="Purchases and contributions"/>
      <Section title="Price history"><div className="panel">{account.prices.length ? account.prices.map(price =>
        <Row key={price.date} title={dateText(price.date, true)} value={price.value}/>) : <Empty title="Price needed"/>}</div></Section>
    </>;
  }
  return <div className="stack">{account.archived && <Pill>Archived</Pill>}{content}
    {archive && <Dialog title="Archive account" close={() => setArchive(false)}>
      <p>Archive {account.name}? Existing activity will stay in the ledger.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions"><Button onClick={() => setArchive(false)}>Cancel</Button><Button kind="danger" onClick={() => {
        try { setState(archiveAccount(state, id)); setArchive(false); go('/accounts'); notify('Account archived'); } catch (failure) { setError(failure.message); }
      }}>Archive account</Button></div>
    </Dialog>}
  </div>;
}

