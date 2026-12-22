import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { archiveAccount, instrumentDraft, paymentDraft, reverseEntry, saveAdjustment, saveCategory, saveEmi, saveInstrument, savePrice, saveTransaction, transactionDraft } from '../shared/actions';
import { groupOf, isCash, isHolding, isLoan } from '../shared/demo';
import { editorSections } from '../shared/editor-presentation';
import { extraFields, instrumentFields, transactionAction, transactionFields } from '../shared/forms';
import { balanceAfter, balances, byId, description, effects, emiDetails, emiSchedule, flow, scheduledLoan, obligations, plansFor, portfolio, posted } from '../shared/ledger';
import { dateText, id, major, months, sum } from '../shared/money';
import { Entry, order } from './browse';
import { Amount, Btn, Empty, Field, Hero, Icon, Input, Panel, Row, Section, Segments, Sheet, Txt, useApp } from './ui';

const actions = { flexDirection:'row', flexWrap:'wrap', gap:8 };
function ErrorText({ message }) {
  const { theme } = useApp();
  return message ? <Txt color={theme.danger} accessibilityRole="alert" accessibilityLiveRegion="assertive">{message}</Txt> : null;
}
function Schedule({ rows, title = 'Schedule', action }) {
  const [date,setDate] = useState('');
  if (!rows.length) return null;
  return <Section title={title}><Panel>{rows.map((row,i) => {
    const key = row.id || row.date;
    return <React.Fragment key={key}><Row title={dateText(row.date,true)} status={row.status} value={row.remain ?? row.total ?? row.amount}
      onPress={() => setDate(date === key ? '' : key)} last={i === rows.length-1 && date !== key}/>
      {date === key && <View style={{padding:8,gap:4}}>
        {['opening','principal','interest','fees','charges','closing','paid'].filter(field => row[field] != null).map(field =>
          <Row key={field} title={field[0].toUpperCase()+field.slice(1)} value={row[field]}/>)}
        {action && row.remain > 0 && <Btn onPress={() => action(row)}>Record {row.incoming ? 'receipt' : 'payment'}</Btn>}
      </View>}
    </React.Fragment>;
  })}</Panel></Section>;
}
function History({ entries, title = 'Activity', after }) {
  return <Section title={title}>{entries.length ? <Panel>{entries.map((entry,i) => <React.Fragment key={entry.id}>
    <Entry entry={entry} last={i === entries.length-1}/>{after?.(entry)}</React.Fragment>)}</Panel> : <Empty title="No entries yet"/>}</Section>;
}
export function Account({ route }) {
  const { state, setState, prefs, open, back, theme, notify } = useApp();
  const [more,setMore] = useState(false), [archive,setArchive] = useState(false), [error,setError] = useState('');
  const account = byId(state.accounts,route.id);
  if (!account) return <Empty title="Record unavailable" action="Back to accounts" onPress={back}/>;
  const key = account.id, kind = account.kind;
  const current = portfolio(state), total = current.totals[key], holding = current.holdings[key];
  const entries = state.entries.filter(e => [e.account,e.target,e.to].includes(key) || isCash(account) && byId(state.accounts,e.account)?.bank === key).sort(order);
  const history = entries.filter(e => posted(e,state.today));
  const events = obligations(state,months(state.today,18),true).filter(e => e.target === key);
  const next = events.find(e => e.id === route.event && e.remain) || events.find(e => e.remain);
  const record = event => open({ name:'Editor',target:key,patch:paymentDraft(event,state.today) });
  const quick = (type, patch = {}) => open({ name:'Editor',target:key,patch:{ type,target:key,account:account.funding || '', ...patch } });
  const moreBtn = <Btn onPress={() => setMore(true)}>More</Btn>;
  let content;
  if (isCash(account) || kind === 'Debit card') {
    const linked = state.accounts.filter(a => a.bank === key && !a.archived);
    content = <>
      <Hero label={kind === 'Debit card' ? 'Linked bank balance' : 'Current balance'} value={kind === 'Debit card' ? current.totals[account.bank] : total}
        icon="Cash & banks" note={'As of ' + dateText(state.today,true)}/>
      <View style={actions}><Btn primary icon="plus" onPress={() => open({ name:'Editor',patch:{account:key} })}>Add transaction</Btn>
        <Btn onPress={() => open({ name:'Activity',filter:{account:key} })}>View all</Btn>{moreBtn}</View>
      {!!linked.length && <Section title="Linked debit cards"><Panel>{linked.map(card => <Row key={card.id} title={card.name} icon="Cards"
        sub={card.last4 ? '•••• ' + card.last4 : undefined} onPress={() => open({ name:'Activity', filter:{account:card.id} })}/>)}</Panel></Section>}
      <History title="Recent activity" entries={entries.slice(0,10)}/>
    </>;
  } else if (kind === 'Credit card') {
    const plans = plansFor(state,key);
    content = <>
      <Hero label="Due this cycle" value={next?.remain || 0} note={next ? 'Due ' + dateText(next.date,true) : 'No unpaid statement'} icon="Cards"/>
      <Panel><Row title="Total owed" value={total}/><Row title="Credit limit" value={account.limit}/>
        <Row title={account.available == null ? 'Estimated available credit' : 'Corrected available credit'} value={account.available ?? Math.max(0,account.limit-total)}/>
        {!prefs.hidden && <Row title="Credit usage" sub={Math.round(total/account.limit*100)+'%'}/>}
        {total > account.limit && <Row title="Over limit" value={total-account.limit}/>}
        <Row title="Statement closing day" sub={'Day ' + account.closing + ' of the month'} last/></Panel>
      <View style={actions}>{(next || total > 0) && <Btn primary onPress={() => next ? record(next) : quick('Payment')}>Record payment</Btn>}
        {next?.fees > 0 && <Btn onPress={() => quick('Capitalized charge',{amount:major(next.fees),event:next.id})}>Post EMI charges</Btn>}{moreBtn}</View>
      <Schedule title="Statements" rows={events} action={record}/>
      <History entries={entries} title="Purchases and payments"/>
      <Section title="EMI plans">{plans.length ? plans.map(plan => {
        const schedule = emiDetails(state,plan);
        return <Section key={plan.id} title={plan.name + ' · ' + schedule.filter(r => !r.remaining).length + '/' + schedule.length + ' paid'}>
          <Schedule rows={schedule.map(row => ({ ...row,remain:row.remaining,status:row.remaining ? 'Planned' : 'Paid' }))}/></Section>;
      }) : <Empty title="No installment plans" detail="Open a posted purchase to convert it to EMI."/>}</Section>
    </>;
  } else if (kind === 'DPS' || kind === 'FD') {
    const dps = kind === 'DPS';
    content = <>
      <Hero label={dps ? 'Contributed so far' : 'Principal held'} value={total} icon="Savings" note={'Matures ' + dateText(account.maturity,true)}/>
      <Panel><Row title="Expected maturity proceeds" value={account.expected ?? null}/>
        {dps ? <Row title="Next installment" value={next?.remain ?? null} sub={next ? dateText(next.date) : undefined} last/> :
          <Row title="Interest received" value={sum(history.filter(e => e.target === key),e => flow(state,e).income)} sub={account.timing} last/>}</Panel>
      <View style={actions}>{next && <Btn primary onPress={() => record(next)}>{dps ? 'Record installment' : next.type === 'Maturity receipt' ? 'Record maturity' : 'Record interest'}</Btn>}{moreBtn}</View>
      <Schedule rows={events} action={record}/><History entries={entries} title="Contribution and receipt history"/>
    </>;
  } else if (isLoan(account)) {
    const lent = account.direction === 'Lent', institutional = kind === 'Institutional loan';
    const payments = history.filter(e => e.type === 'Payment');
    const schedule = scheduledLoan(state,account);
    content = <>
      <Hero label={institutional ? 'Interest left to pay' : lent ? account.name + ' owes me' : 'I owe ' + account.name}
        value={institutional ? schedule.interest ?? null : total} note={!total && !schedule.total ? 'Settled' : schedule.payoff ? 'Expected payoff ' + dateText(schedule.payoff,true) : dateText(account.due)} icon="Loans"/>
      <Panel>{institutional ? <><Row title="Remaining principal" value={total}/><Row title="Future fees" value={schedule.fees ?? null}/>
        <Row title="Total remaining payments" value={schedule.total ?? null}/></> : <Row title="Principal repaid" value={sum(payments,e => e.amount-(e.interest||0)-(e.fees||0))}/>}
        <Row title={lent ? 'Interest received' : 'Interest paid'} value={institutional && account.existing ? null : sum(payments,e => e.interest || 0)} last/></Panel>
      <View style={actions}>{(total > 0 || schedule.total > 0) && <Btn primary onPress={() => next ? record(next) : quick('Payment')}>{lent ? 'Record payment I received' : 'Record payment I made'}</Btn>}{moreBtn}</View>
      {!!schedule.problem && institutional && <Empty title="Estimate unavailable" detail={schedule.problem} action="Add terms" onPress={() => open({ name:'Instrument',id:key })}/>}
      <Schedule rows={schedule.rows} title="Remaining payments"/>
      <History entries={entries} title="Payment history" after={e => e.type === 'Payment' && posted(e,state.today) ?
        <Row title="Principal after payment" value={balanceAfter(state,e,key)}/> : null}/>
    </>;
  } else if (isHolding(account)) {
    content = <>
      <Hero label="Market value" value={holding.market} note={holding.price ? 'Price as of ' + dateText(holding.price.date,true) : 'Price needed'} icon="Investments"/>
      <Panel><Row title="Cumulative cost" value={holding.cost}/><Row title="Units held" sub={prefs.hidden ? '••••••' : String(holding.quantity/1000000)}/>
        <Row title="Latest unit price" value={holding.price?.value ?? null}/><Row title="Unrealized change" value={holding.gain} signed last/></Panel>
      <View style={actions}><Btn primary onPress={() => open({ name:'Price',id:key })}>Update price</Btn>
        <Btn onPress={() => quick('Contribution')}>{kind === 'SIP' ? 'Record contribution' : 'Record purchase'}</Btn>{moreBtn}</View>
      <History title="Purchases and contributions" entries={entries}/>
      <Section title="Price history">{account.prices.length ? <Panel>{account.prices.map((price,i) => <Row key={price.date}
        title={dateText(price.date,true)} value={price.value} last={i === account.prices.length-1}/>)}</Panel> : <Empty title="Price needed"/>}</Section>
    </>;
  }
  return <>
    {route.entry && <Btn onPress={() => open({ name:'Entry',id:route.entry })}>View entry</Btn>}
    {account.archived && <Txt color={theme.secondary}>Archived</Txt>}{content}
    {more && <Sheet title={account.name} close={() => setMore(false)}>
      <Btn onPress={() => {setMore(false);open({name:'Instrument',id:key});}}>Edit {['DPS','FD'].includes(kind) ? 'terms' : 'details'}</Btn>
      {isCash(account) && <Btn onPress={() => {setMore(false);open({name:'Adjustment',id:key});}}>Adjust balance</Btn>}
      {!account.archived && <Btn onPress={() => {setMore(false);setError('');setArchive(true);}}>Archive account</Btn>}
    </Sheet>}
    {archive && <Sheet title="Archive account?" close={() => setArchive(false)}><Txt>{account.name} will stay in past activity.</Txt>
      <ErrorText message={error}/><Btn onPress={() => setArchive(false)}>Cancel</Btn><Btn primary onPress={() => {
        try {setState(archiveAccount(state,key));setArchive(false);notify('Account archived');back();} catch(failure) {setError(failure.message);}
      }}>Archive account</Btn></Sheet>}
  </>;
}

export function Record({ route }) {
  const { state, setState, open, prefs, notify, back } = useApp();
  const [reverse,setReverse] = useState(false), [error,setError] = useState('');
  const entry = byId(state.entries,route.id);
  if (!entry) return <Empty title="Record unavailable" action="Back" onPress={back}/>;
  const detail = description(state,entry), plan = state.emis.find(e => e.entry === entry.id);
  const edit = !entry.reversed && !['Open loan','Adjustment'].includes(entry.type);
  const conversion = !entry.reversed && !entry.planned && entry.type === 'Expense' && byId(state.accounts,entry.account)?.kind === 'Credit card';
  const totals = balances(state);
  return <>
    <Hero label={detail.title} value={detail.amount} note={detail.sub} icon="entry"/>
    <View style={actions}>
      {edit && <Btn primary onPress={() => open({ name:'Editor',id:entry.id })}>Edit</Btn>}
      {entry.planned && !entry.reversed && <Btn onPress={() => open({ name:'Editor',id:entry.id,patch:{ status:'Recorded',date:state.today } })}>Record now</Btn>}
      {conversion && !plan && <Btn onPress={() => open({ name:'EMI',id:entry.id })}>Convert to EMI</Btn>}
      {plan && <Btn onPress={() => open({name:'Account',id:plan.account})}>View EMI plan</Btn>}
      {!entry.reversed && <Btn onPress={() => {setReverse(true);setError('');}}>Reverse entry</Btn>}
    </View>
    <Panel><Row title="Status" sub={entry.reversed ? 'Reversed' : entry.planned ? 'Planned' : 'Recorded'}/>
      <Row title="Date" sub={dateText(entry.date,true)}/><Row title="Type" sub={entry.type}/>
      {!!entry.account && <Row title="Account" sub={byId(state.accounts,entry.account)?.name}/>}
      {!!entry.category && <Row title="Category" sub={byId(state.categories,entry.category)?.name}/>}
      {!!entry.target && <Row title="Related account" sub={byId(state.accounts,entry.target)?.name} onPress={() => open({name:'Account',id:entry.target})}/>}
      {!!entry.interest && <Row title="Interest" value={entry.interest}/>}
      {!!entry.note && <Row title="Note" sub={entry.note} last/>}</Panel>
    {reverse && <Sheet title="Reverse entry?" close={() => setReverse(false)}>
      <Txt>{detail.title} will stay in Activity as a reversed entry.</Txt>
      {!entry.planned && Object.entries(effects(state,entry)).map(([key,amount]) => <Row key={key}
        title={byId(state.accounts,key)?.name} value={totals[key]-amount} sub="After reversal"/>)}
      <ErrorText message={error}/><Btn onPress={() => setReverse(false)}>Cancel</Btn><Btn primary onPress={() => {
        try {setState(reverseEntry(state,entry.id));setReverse(false);notify('Entry reversed');} catch(failure) {setError(prefs.hidden ? 'The linked balances prevent reversal.' : failure.message);}
      }}>Reverse entry</Btn>
    </Sheet>}
  </>;
}

function CategoryEdit({ item, type, close, select }) {
  const { state, setState, notify } = useApp();
  const [name,setName] = useState(item?.name || ''), [error,setError] = useState('');
  const archived = state.categories.some(c => c.archived && c.type === type && c.name.toLowerCase() === name.trim().toLowerCase());
  return <Sheet title={item ? 'Rename category' : 'New category'} close={close}>
    <Input label="Category name" value={name} onChange={setName}/><ErrorText message={error}/>
    <Btn primary onPress={() => {try {
      const result = saveCategory(state,{name,type,restore:archived},item?.id);
      setState(result.state);select?.(result.id);notify(archived ? 'Category restored' : 'Category saved');close();
    } catch(failure) {setError(failure.message);}}}>{archived ? 'Restore category' : 'Save category'}</Btn>
  </Sheet>;
}

export function Categories() {
  const { state, setState } = useApp();
  const [type,setType] = useState('Expense'),[search,setSearch] = useState(''),[edit,setEdit] = useState(null);
  return <>
    <Segments values={['Expense','Income']} selected={type} change={setType}/>
    <Input label="Search categories" value={search} onChange={setSearch}/>
    <Btn primary onPress={() => setEdit({})}>New category</Btn>
    <Panel>{state.categories.filter(c => c.type === type && c.name.toLowerCase().includes(search.toLowerCase())).map(c =>
      <View key={c.id}><Row title={c.name} status={c.archived ? 'Archived' : undefined} last/>
        <View style={{...actions,padding:8}}><Btn onPress={() => setEdit(c)}>Rename</Btn>
          <Btn onPress={() => setState({ ...state,categories:state.categories.map(row => row.id === c.id ? {...row,archived:!c.archived} : row) })}>
            {c.archived ? 'Restore' : 'Archive'}</Btn></View></View>)}</Panel>
    {edit && <CategoryEdit type={type} item={edit.id ? edit : null} close={() => setEdit(null)}/>}
  </>;
}

export function Editor({ route }) {
  const { state,setState,prefs,setPrefs,back,replace,notify,setDirty,theme } = useApp();
  const mode = route.name;
  const account = byId(state.accounts,route.id);
  const entry = byId(state.entries,route.id);
  const [draft,setDraft] = useState(() => mode === 'Editor' ? transactionDraft(entry,state.today,{direction:'Borrowed',...route.patch}) :
    mode === 'Instrument' ? {...instrumentDraft(account,state.today,route.kind),...(route.direction ? { direction:route.direction } : {})} :
    mode === 'EMI' ? {principal:major(entry?.amount),count:'3',first:months(state.today,1),charges:''} : {date:state.today});
  const initial = useRef(JSON.stringify(draft));
  const [fixed] = useState(id);
  const lock = useRef(false);
  const [error,setError] = useState(''), [category,setCategory] = useState(false), [typeChange,setTypeChange] = useState('');
  const dirty = JSON.stringify(draft) !== initial.current;
  useEffect(() => { setDirty(dirty); return () => setDirty(false); },[dirty,setDirty]);
  const target = byId(state.accounts,draft.target);
  const fields = mode === 'Editor' ? transactionFields(state,draft,{edit:!!entry,locked:!!route.target}) :
    mode === 'Instrument' ? instrumentFields(state,draft,!!account) : extraFields[mode.toLowerCase()];
  const save = () => {
    if (mode === 'Editor') return saveTransaction(state,draft,entry?.id || fixed);
    if (mode === 'Instrument') return saveInstrument(state,draft,account?.id || fixed,fixed+'-opening');
    if (mode === 'EMI') return saveEmi(state,route.id,draft,fixed);
    if (mode === 'Price') return { state:savePrice(state,route.id,draft),id:route.id };
    return saveAdjustment(state,route.id,draft.balance,draft.date,draft.note,fixed);
  };
  let preview;
  try { preview = save(); } catch {}
  const prior = portfolio(state);
  const updated = preview ? portfolio(preview.state) : null;
  const changed = updated ? Object.entries(updated.totals).filter(([key,value]) => prior.totals[key] !== value) : [];
  const plan = preview && mode === 'EMI' ? byId(preview.state.emis,preview.id) : null;
  const planned = mode === 'Editor' && (draft.date > state.today || draft.status === 'Planned');
  const changeType = type => {setDraft({ type, date:draft.date, amount:draft.amount, note:draft.note, direction:'Borrowed',status:'Recorded' });setTypeChange('');};
  function submit() {
    if (lock.current) return;
    lock.current = true;
    try {
      const result = save();
      setState(result.state); setDirty(false);
      notify(mode === 'Editor' ? planned ? 'Planned entry saved' : 'Entry recorded' : 'Changes saved');
      if (mode === 'Instrument' || draft.type === 'Personal loan') replace({name:'Account',id:result.id});
      else if (mode === 'Price' || mode === 'EMI') replace({name:'Account',id:account?.id || entry.account});
      else if (route.target) replace({name:'Account',id:route.target,entry:result.id});
      else replace({name:'Entry',id:result.id});
    } catch(failure) { setError(failure.message);lock.current = false; }
  }
  if (prefs.hidden) return <Empty title="Amounts are hidden" detail="Reveal amounts to review your balance changes." action="Reveal amounts"
    onPress={() => setPrefs({ ...prefs,hidden:false })}/>;
  const action = mode === 'Editor' ? transactionAction(draft,!!entry,target) : mode === 'Instrument' && !account ? 'Add account' :
    mode === 'EMI' ? 'Confirm plan' : mode === 'Adjustment' ? 'Record adjustment' : 'Save changes';
  return <>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:14,paddingVertical:14}}>
    {!!target && <Txt weight={600}>{target.name}</Txt>}
    {editorSections(fields, {Editor:'transaction',Instrument:'instrument'}[mode] || mode, draft).map(group => {
      const children = <>
        {group.title && <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
          <View style={{width:27,height:27,borderRadius:8,backgroundColor:theme.selected,alignItems:'center',justifyContent:'center'}}>
            <Icon name={group.icon} size={15}/>
          </View>
          <Txt accessibilityRole="header" weight={700} size={15}>{group.title}</Txt>
        </View>}
        {group.fields.map(meta => <Field key={meta.key} meta={meta} value={draft[meta.key]} large={group.presentation === 'amount'}
          categoryAction={() => setCategory(true)} change={value => {
            setError('');
            if (meta.key === 'type' && draft.type !== value) {
              if (draft.category || draft.to || draft.target) setTypeChange(value); else changeType(value);
            } else setDraft({ ...draft,[meta.key]:value });
          }}/>)}
      </>;
      return group.presentation === 'choices' ? <View key="choices">{children}</View> :
        <Panel key={group.title || group.presentation || 'details'} tint={group.presentation === 'amount'} style={{padding:12,gap:12}}>{children}</Panel>;
    })}
    {planned && <Txt>Planned entries affect balances when recorded.</Txt>}
    {!!changed.length && <Section title="Balance preview"><Panel>{changed.map(([key,value]) =>
      <Row key={key} title={byId(preview.state.accounts,key)?.name} value={value}/>)}</Panel></Section>}
    {preview && mode === 'Price' && <Panel><Row title="Previous valuation" value={prior.holdings[route.id].market}/>
      <Row title="Revised valuation" value={updated.holdings[route.id].market} last/></Panel>}
    {preview && account?.maturity && draft.maturity && account.maturity !== draft.maturity && <Txt>Previous maturity {dateText(account.maturity,true)} · Revised maturity {dateText(draft.maturity,true)}. Confirmed records stay in history.</Txt>}
    {plan && <Schedule title="Installment preview" rows={emiSchedule(plan)}/>}
    <ErrorText message={error}/>
    </ScrollView>
    <View style={{...actions,paddingVertical:10,borderTopWidth:1,borderColor:theme.divider,justifyContent:'flex-end'}}><Btn onPress={back}>Cancel</Btn><Btn primary icon="check" onPress={submit}>{action}</Btn></View>
    {category && <CategoryEdit type={draft.type} close={() => setCategory(false)} select={key => setDraft(previous => ({ ...previous,category:key }))}/>}
    {typeChange && <Sheet title="Change entry type?" close={() => setTypeChange('')}>
      <Txt>Fields specific to {draft.type.toLowerCase()} will be cleared.</Txt>
      <Btn onPress={() => setTypeChange('')}>Keep editing</Btn><Btn primary onPress={() => changeType(typeChange)}>Change type</Btn>
    </Sheet>}
  </>;
}

