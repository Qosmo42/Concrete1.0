import React, { useState } from 'react';
import { dateText, major, months, money, sum } from '../shared/money.js';
import { byId, flow, report } from '../shared/ledger.js';
import { Amount, Button, Empty, EntryRow, Hero, Icon, Link, Row, Section, Segments, useApp } from './ui.jsx';
import { paymentDraft } from '../shared/actions.js';
import { CategoryDialog } from './editors.jsx';

const views = [['flow', 'Income & spending'], ['cash', 'Cash outlook'], ['net', 'Net worth']];
const month = date => dateText(date).split(' ').at(-1);

function Plot({ rows, view, future, selected, setSelected }) {
  const flowMode = view === 'flow';
  const series = flowMode ? rows.flatMap(row => [row.income, row.expense]) : rows.map(row => view === 'net' && row.unknown.length ? null : row[view]);
  const known = series.filter(value => value != null);
  const min = Math.min(0, ...known), max = Math.max(1, ...known);
  const range = max - min;
  const markers = [max, Math.round((max + min) / 2), min];
  const x = index => (index + .5) * 600 / 3;
  const y = value => (max - value) * 164 / range + 16;
  const values = rows.map((row, index) => [x(index), flowMode || series[index] == null ? null : y(series[index])]);
  const available = values.filter(point => point[1] != null);
  const cellLabel = row => flowMode ? month(row.start) + ', income ' + money(row.income) + ', spending ' + money(row.expense) :
    month(row.start) + ', ' + money(view === 'net' && row.unknown.length ? null : row[view]);
  return <div className="plot">
    <div className="axis" aria-hidden="true">{markers.map((value, index) => <span key={index}>{Math.abs(value) >= 100000 ? (value < 0 ? '−' : '') + '৳' + Math.round(Math.abs(value) / 100000) + 'k' : money(value)}</span>)}</div>
    <div className="chart-body">
      <svg viewBox="0 0 600 198" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <pattern id="income-estimate" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <path d="M 0 0 L 0 8" className="series-income" strokeWidth="5"/>
          </pattern>
          <pattern id="expense-estimate" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <path d="M 0 0 L 0 8" className="series-expense" strokeWidth="5"/>
          </pattern>
        </defs>
        {markers.map((value, i) => <path key={i} d={'M0 ' + y(value) + 'H600'} className="gridline"/>)}
        {min < 0 && <path d={'M0 ' + y(0) + 'H600'} className="zero"/>}
        {flowMode ? rows.map((row, i) => <g key={row.start} opacity={selected === i ? 1 : .72}>
          {['income', 'expense'].map((key, n) => <rect key={key} x={x(i) - 41 + n * 43} y={y(row[key])}
            width="39" height={Math.max(0, y(0) - y(row[key]))} rx="4" className={'bar-' + key}
            style={future ? { fill: 'url(#' + key + '-estimate)' } : undefined}/>)}
        </g>) : <>
          {values.map(([cx, cy], i) => i > 0 && cy != null && values[i - 1][1] != null &&
            <path key={i} d={'M' + values[i - 1].join(' ') + 'L' + cx + ' ' + cy} className={'trend ' + (future ? 'estimated' : '')}/>)}
          {available.map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r={cx === x(selected) ? 8 : 5} className="trend-point"/>)}
        </>}
      </svg>
      <div className="chart-hits">{rows.map((row, index) => <button key={row.start} aria-label={cellLabel(row)}
        aria-pressed={selected === index} onFocus={() => setSelected(index)} onPointerEnter={() => setSelected(index)} onClick={() => setSelected(index)}>
        <span>{month(row.start)}</span></button>)}</div>
    </div>
  </div>;
}

export function Insights() {
  const { state, prefs, query, go, draftGo } = useApp();
  const future = query.get('period') === 'forecast';
  const view = views.some(([key]) => key === query.get('view')) ? query.get('view') : 'flow';
  const [selected, setSelected] = useState(future ? 0 : 2);
  const [table, setTable] = useState(false);
  const { periods, shortfall, projected } = report(state, future);
  const current = periods[selected];
  const change = patch => {
    if (patch.period) setSelected(patch.period === 'forecast' ? 0 : 2);
    go('/insights?' + new URLSearchParams({ view, period: future ? 'forecast' : 'actual', ...patch }), { replace: true });
  };
  const categoryMap = new Map();
  for (const entry of current.entries) {
    const { expense } = flow(state, entry);
    if (expense) categoryMap.set(entry.category || 'uncategorized', (categoryMap.get(entry.category || 'uncategorized') || 0) + expense);
  }
  const ranks = [...categoryMap].sort((a, b) => b[1] - a[1]);
  const netRows = [['Cash & banks', 'cash'], ['Savings held', 'savings'], ['Valued investments', 'investments'],
    ['Owed to me', 'receivable'], ['Card debt', 'cards'], ['I owe', 'loans']];
  const headline = view === 'flow' ? 'Spending in ' + month(current.start) : view === 'cash' ? 'Ending cash' : 'Net worth';
  const value = view === 'flow' ? current.expense : view === 'net' && current.unknown.length ? null : current[view];
  return <div className="stack">
    <div className="insight-controls">
      <Segments values={views} value={view} label="Insights view" setValue={key => change({ view: key })}/>
      <Segments values={[[ 'actual', 'Recorded' ], ['forecast', 'Forecast']]} value={future ? 'forecast' : 'actual'} label="Period"
        setValue={key => change({ period: key })}/>
    </div>
    {future && !projected.length ? <Empty title="No planned entries" detail="Add expected income or expenses to see a projection." action="Add planned entry"
      onClick={() => draftGo('/add', { status: 'Planned', date: months(state.today, 1) })}/> : <section className="panel analytics">
      <div className="analytics-head"><div><span className="metric-label">{headline}</span><Amount value={value}/><small>{dateText(current.start)} – {dateText(current.end)} · {future ? 'Estimate' : 'Recorded'}</small></div>
        <Button icon={table ? 'chart' : 'activity'} onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'View as chart' : 'View as table'}</Button></div>
      {prefs.hidden ? <Empty title="Amounts are hidden" detail="Reveal amounts to view the chart."/> : table ?
        <table><caption>{future ? 'Estimated periods' : 'Recorded periods'}</caption><thead><tr><th scope="col">Month</th><th scope="col">{view === 'flow' ? 'Income' : headline}</th>
          {view === 'flow' && <th scope="col">Spending</th>}</tr></thead>
          <tbody>{periods.map((row, index) => <tr key={row.start}><th scope="row"><button className="text-button" type="button" onClick={() => setSelected(index)} aria-pressed={selected === index}>{month(row.start)}</button></th>
            <td><Amount value={view === 'flow' ? row.income : view === 'net' && row.unknown.length ? null : row[view]}/></td>
            {view === 'flow' && <td><Amount value={row.expense}/></td>}</tr>)}</tbody></table> :
        <Plot rows={periods} view={view} future={future} selected={selected} setSelected={setSelected}/>}
      <div className="legend">
        {view === 'flow' ? <><span><i/>{future ? 'Estimated income' : 'Income'}</span><span><i className="compare"/>{future ? 'Estimated spending' : 'Spending'}</span></> :
          <span><i className={future ? 'dashed' : ''}/>{future ? 'Estimated value' : 'Recorded value'}</span>}
      </div>
    </section>}
    {future && shortfall && <div className="error"><strong>Projected cash shortfall</strong> · {dateText(shortfall.date, true)}</div>}
    {view === 'flow' && <Section title="Spending by category"><div className="panel">{ranks.length ? ranks.map(([key, amount]) =>
      <Row key={key} icon={byId(state.categories, key)?.icon || 'tag'} title={byId(state.categories, key)?.name || 'Interest and other charges'}
        to={!future && key !== 'uncategorized' ? '/activity?month=' + current.start.slice(0, 7) + '&category=' + key : undefined} value={amount}/>) :
      <Empty title="No spending in this period"/>}</div></Section>}
    {view === 'net' && <Section title="Assets and debts"><div className="panel">
      {netRows.map(([label, key]) => <Row key={key} title={label} value={['cards', 'loans'].includes(key) ? -current[key] : current[key]}
        to={key === 'cash' ? '/accounts?group=cash' : key === 'investments' ? '/accounts?group=investments' : undefined}/>)}
      {current.unknown.length > 0 && <Row title="Valuation incomplete" sub={current.unknown.join(', ') + ' · Price needed'}/>}
    </div></Section>}
    <details className="panel disclosure"><summary>How calculated</summary><div className="stack">
      <p>{view === 'flow' ? 'Recorded income and expense include interest and posted charges. Principal, transfers and balance adjustments stay outside spending.' :
        view === 'cash' ? 'Cash and bank balances plus planned receipts, less scheduled cash outflows. Overdue amounts are assumed due today.' :
        'Cash, savings, valued investments and receivables, less card and loan principal. Money lent is tracked separately from cash.'}</p>
      {future && <p>Estimates include unpaid schedules and manual plans. Investment prices are held constant at the latest recorded value.</p>}
      {view === 'net' && Object.entries(current.holdings).map(([key, holding]) => <Row key={key} title={byId(state.accounts, key)?.name}
        sub={holding.price ? 'Price dated ' + dateText(holding.price.date, true) : 'Price needed'}/>)}
      {!!current.entries.length && <div className="panel">{current.entries.map(entry => byId(state.entries, entry.id) ? <EntryRow key={entry.id} entry={entry}/> :
        <Row key={entry.id} title={entry.label || entry.type} sub={dateText(entry.date)} value={entry.amount} status="Estimated"
          onClick={entry.event?.startsWith('repeat-') ? () => draftGo('/add', paymentDraft(entry, state.today)) : undefined}/>)}</div>}
    </div></details>
    {future && <Button onClick={() => draftGo('/add', { status: 'Planned', date: months(state.today, 1) })} icon="plus">Add planned entry</Button>}
    {query.get('ad') === 'demo' && <aside className="panel ad"><small>Advertisement · Demo</small><strong>Notebook Studio</strong><span>Fictional stationery placement</span></aside>}
  </div>;
}

export function Settings() {
  const { prefs, setPrefs } = useApp();
  return <div className="stack">
    <Section title="Appearance"><div className="panel setting">
      <Segments values={[[ 'system', 'System' ], ['light', 'Light'], ['dark', 'Dark']]} value={prefs.theme}
        setValue={theme => setPrefs(p => ({ ...p, theme }))} label="Appearance"/>
    </div></Section>
    <Section title="Privacy"><div className="panel setting"><label className="toggle"><input type="checkbox" checked={prefs.hidden}
      onChange={e => setPrefs(p => ({ ...p, hidden: e.target.checked }))}/> Hide amounts</label></div></Section>
    <Section title="Categories"><div className="panel"><Row title="Manage categories" sub="Create, rename, archive or restore" icon="tag" to="/settings/categories"/></div></Section>
    <Section title="About demo data"><div className="panel setting"><p>Demo records are fictional and reset when you refresh or restart. Appearance and privacy preferences stay on this device.</p>
      <p>Every feature is free. The ad preview uses a static sample placement.</p><Link to="/insights?ad=demo" className="text-link">Preview sample ad<Icon name="next" size={16}/></Link></div></Section>
  </div>;
}

export function Categories() {
  const { state, setState, notify } = useApp();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('Expense');
  const [edit, setEdit] = useState(null);
  const rows = state.categories.filter(c => c.type === type && c.name.toLowerCase().includes(search.toLowerCase()));
  return <div className="stack">
    <div className="toolbar">
      <label className="search"><Icon name="search" size={18}/><input aria-label="Search categories" placeholder="Search categories" value={search} onChange={e => setSearch(e.target.value)}/></label>
      <Button kind="primary" icon="plus" onClick={() => setEdit({ type, name: '' })}>New category</Button>
    </div>
    <Segments values={['Expense', 'Income']} value={type} setValue={setType} label="Category type"/>
    <div className="panel">{rows.length ? rows.map(category => <div className="category-row" key={category.id}>
      <span className="row-icon"><Icon name={category.icon}/></span><span><strong>{category.name}</strong>{category.archived && <small>Archived</small>}</span>
      <Button onClick={() => setEdit(category)}>Rename</Button><Button onClick={() => {
        setState({ ...state, categories: state.categories.map(c => c.id === category.id ? { ...c, archived: !c.archived } : c) });
        notify(category.archived ? 'Category restored' : 'Category archived');
      }}>{category.archived ? 'Restore' : 'Archive'}</Button></div>) : <Empty title="No matching categories"/>}</div>
    {edit && <CategoryDialog type={type} edit={edit.id ? edit : null} close={() => setEdit(null)}/>}
  </div>;
}

