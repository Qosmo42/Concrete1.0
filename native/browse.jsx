import React, { useState } from 'react';
import { FlatList, Image, Pressable, Switch, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';
import { dateText, days, monthText, months, sum } from '../shared/money';
import { paymentDraft } from '../shared/actions';
import { groupOf, groups, isLoan } from '../shared/demo';
import { byId, description, flow, obligations, portfolio, posted, report } from '../shared/ledger';
import { Amount, Btn, Empty, Field, Hero, Icon, Input, Panel, Row, Section, Segments, Sheet, Txt, useApp, useRemembered } from './ui';

const landscape = require('../shared/assets/lavender-valley.png');

export const order = (a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
export const nextEvents = state => obligations(state, days(state.today, 29));
export const eventRoute = e => ({ name:'Account', id:e.target, event:e.id });
export function Entry({ entry, last }) {
  const { state, open } = useApp();
  const item = description(state, entry);
  return <Row title={item.title} sub={item.sub} value={item.amount} signed={item.positive} positive={item.positive} icon={item.icon}
    status={entry.reversed ? 'Reversed' : entry.planned ? 'Planned' : undefined} last={last} onPress={() => open({ name:'Entry', id:entry.id })}/>;
}
const Event = ({ event, last }) => {
  const { open } = useApp();
  return <Row title={event.label} sub={event.name + ' · ' + dateText(event.date)} value={event.remain} icon={event.type === 'Contribution' ? 'Savings' : event.type === 'Payment' && !event.incoming ? 'Cards' : 'upcoming'}
    status={event.status === 'Overdue' ? 'Overdue' : undefined} last={last} onPress={() => open(eventRoute(event))}/>;
};

export function Home() {
  const { state, open, width, theme } = useApp();
  const totals = portfolio(state);
  const previous = portfolio(state, days(state.today.slice(0, 7) + '-01', -1));
  const events = nextEvents(state);
  const upcoming = events.filter(e => !e.incoming && e.date >= state.today);
  const expected = events.filter(e => e.incoming && e.date >= state.today);
  const recent = state.entries.filter(e => posted(e,state.today)).sort(order).slice(0, width >= 960 ? 5 : 3);
  const info = [
    ['Available cash', totals.cash, 'Accounts', { name:'Accounts', group:'Cash & banks' }, 'Cash and bank balances'],
    ['Due in 30 days', sum(upcoming, e => e.remain), 'upcoming', { name:'Upcoming' }, upcoming.length + ' payments scheduled'],
    ['Net worth', totals.unknown.length ? null : totals.net,'Insights', { name:'Insights', view:'net' }, totals.unknown.length || previous.unknown.length ? 'No comparison yet' : 'vs April'],
  ];
  const wide = width >= 960;
  const metric = ([label, value, icon, route, note], index) => {
    const lead = index === 0;
    const tone = lead ? { fill:'#4D2499', edge:'#4D2499', ink:'#FFFFFF', tile:'#7045AF' } :
      index === 1 ? theme.peach : theme.mint;
    return <Pressable key={label} accessibilityRole="button" onPress={() => open(route)}
      style={({ pressed }) => ({ flex:wide || !lead ? 1 : undefined, minWidth:0, overflow:'hidden', gap:5,
        justifyContent:'center', minHeight:lead ? wide ? 225 : 155 : 105, padding:lead ? 16 : 10,
        borderWidth:1, borderColor:pressed ? tone.ink : tone.edge, borderRadius:lead ? 23 : 18, backgroundColor:tone.fill })}>
      {lead && <Image source={landscape} accessible={false} importantForAccessibility="no" resizeMode="contain"
        style={{position:'absolute',width:wide ? '64%' : '48%',height:'100%',right:0,bottom:0,opacity:.87}}/>}
      <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
        <View style={{width:28,height:28,borderRadius:9,alignItems:'center',justifyContent:'center',backgroundColor:tone.tile}}>
          <Icon name={icon} size={16} color={tone.ink}/>
        </View>
        <Txt color={tone.ink} size={lead ? 14 : 13} weight={600} style={{flex:1}}>{label}</Txt>
        <Icon name="upRight" size={15} color={tone.ink}/>
      </View>
      <Amount value={value} size={lead ? wide ? 52 : 37 : wide ? 26 : 19} color={tone.ink}/>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:4}}>
        {index === 2 && note === 'vs April' && <Amount value={totals.net - previous.net} size={12} signed
          color={totals.net >= previous.net ? theme.positive : theme.danger}/>}
        <Txt size={12} color={tone.ink}>{note}</Txt>
      </View>
    </Pressable>;
  };
  return <>
    <Panel style={{alignSelf:'flex-start',borderRadius:50,paddingHorizontal:10,paddingVertical:4}}>
      <Txt size={12} color={theme.secondary} weight={500}>Demo data · {dateText(state.today)}</Txt>
    </Panel>
    {state.accounts.length ? <View style={{flexDirection:wide ? 'row' : 'column',gap:10}}>
      {metric(info[0],0)}
      <View style={{flex:wide ? .75 : undefined,flexDirection:wide ? 'column' : 'row',gap:10}}>
        {info.slice(1).map((item,index) => metric(item,index+1))}
      </View>
    </View> : <Empty title="Add your first account" action="Add account" onPress={() => open({ name:'Instrument' })}/>}
    <Section title="Upcoming" action="View all" onPress={() => open({ name:'Upcoming' })}>
      {upcoming.length ? <Panel>{upcoming.slice(0,3).map((e,i,a) => <Event key={e.id} event={e} last={i === a.length-1}/>)}</Panel> :
        <Empty title="Nothing due in the next 30 days"/>}
      {!!expected.length && <Panel style={{backgroundColor:theme.mint.fill,borderColor:theme.mint.edge}}><Row title="Expected back" icon="downLeft" sub={dateText(expected[0].date)} value={sum(expected,e => e.remain)}
        onPress={() => open({ name:'Upcoming', incoming:true })} last/></Panel>}
    </Section>
    <Section title="Recent activity" action="View all" onPress={() => open({ name:'Activity' })}>
      {recent.length ? <Panel>{recent.map((entry,index) => <Entry key={entry.id} entry={entry} last={index === recent.length-1}/>)}</Panel> :
        <Empty title="No transactions yet" onPress={() => open({ name:'Editor' })} action="Add expense"/>}
    </Section>
  </>;
}

export function Upcoming({ route }) {
  const { state } = useApp();
  const [incoming, setIncoming] = useRemembered('receipts', !!route.incoming);
  const events = nextEvents(state).filter(e => !!e.incoming === incoming);
  const due = events.filter(e => e.date >= state.today), overdue = events.filter(e => e.date < state.today);
  return <>
    <Segments values={[[false,'To pay'],[true,'Expected back']]} selected={incoming} change={setIncoming}/>
    <Hero label={incoming ? 'Expected back' : 'Due in 30 days'} value={sum(due,e => e.remain)}
      note={dateText(state.today) + ' – ' + dateText(days(state.today,29))} icon="upcoming"/>
    {!!overdue.length && <Section title="Overdue"><Panel><Row title="Total overdue" value={sum(overdue,e => e.remain)}/>
      {overdue.map(e => <Event key={e.id} event={e}/>)}</Panel></Section>}
    <Section title="Next 30 days">{due.length ? <Panel>{due.map((e,i) => <Event key={e.id} event={e} last={i === due.length-1}/>)}</Panel> :
      <Empty title={incoming ? 'No expected receipts in the next 30 days' : 'Nothing due in the next 30 days'}/>}</Section>
  </>;
}

const blank = {from:'',to:'',account:'',category:'',type:''};
export function Activity({ route }) {
  const { state, activity, setActivity, open, scrollTo, saveScroll } = useApp();
  const [edit, setEdit] = useState(null);
  const { search, period, filter } = activity;
  const active = { ...filter, ...route.filter };
  const selected = route.month || period;
  const rows = state.entries.filter(e => {
    const item = description(state,e);
    return (!active.from || e.date >= active.from) && (!active.to || e.date <= active.to) &&
      (active.from || active.to || selected === 'all' || e.date.startsWith(selected)) &&
      (!active.account || [e.account,e.target,e.to].includes(active.account)) && (!active.category || e.category === active.category) &&
      (!active.type || e.type === active.type) && (item.title + ' ' + item.sub + ' ' + e.type).toLowerCase().includes(search.toLowerCase());
  }).sort(order);
  const periods = [...new Set([state.today.slice(0,7), ...state.entries.map(e => e.date.slice(0,7))])].sort().reverse();
  const config = [
    { key:'from',label:'From date',input:'date' }, { key:'to',label:'To date',input:'date' },
    ...[['account','Account',state.accounts],['category','Category',state.categories],
      ['type','Type',[...new Set(state.entries.map(e => e.type))].map(type => ({id:type,name:type}))]].map(([key,label,items]) =>
      ({ key,label,input:'select',options:[{value:'',label:'All'},...items.map(item => ({value:item.id,label:item.name}))] })),
  ];
  const clear = () => setActivity({ search:'', period:'all', filter:blank });
  return <FlatList keyboardShouldPersistTaps="handled"
    keyExtractor={item => item.id} data={rows} initialNumToRender={18} maxToRenderPerBatch={12} windowSize={7}
    contentContainerStyle={{ paddingBottom:20, gap:4 }}
    contentOffset={{ x:0, y:scrollTo }} onScroll={e => saveScroll(e.nativeEvent.contentOffset.y)} scrollEventThrottle={32}
    ListHeaderComponent={<View style={{ gap:8, paddingBottom:8 }}>
      <Input label="Search transactions" value={search} onChange={text => setActivity({ ...activity, search:text })}/>
      <Field meta={{label:'Month', options:[{value:'all',label:'All dates'},...periods.map(p => ({value:p,label:monthText(p)}))]}} value={selected}
        change={value => setActivity({ ...activity,period:value })}/>
      <Btn onPress={() => setEdit(active)}>Filters{Object.values(active).filter(Boolean).length ? ' (' + Object.values(active).filter(Boolean).length + ')' : ''}</Btn>
      {edit && <Sheet title="Filter activity" close={() => setEdit(null)}>
        {config.map(meta => <Field key={meta.key} meta={meta} value={edit[meta.key]} change={value => setEdit({ ...edit,[meta.key]:value })}/>)}
        <Btn onPress={() => setEdit(blank)}>Clear all</Btn><Btn primary onPress={() => { setActivity({ ...activity,filter:edit });setEdit(null); }}>Apply filters</Btn>
      </Sheet>}
    </View>}
    ListEmptyComponent={<Empty title={state.entries.length ? 'No matches' : 'No transactions yet'} action={state.entries.length ? 'Clear filters' : 'Add expense'}
      onPress={state.entries.length ? clear : () => open({ name:'Editor' })}/>}
    renderItem={({ item,index }) => <View>{!index || rows[index-1].date !== item.date ?
      <Txt weight={600} style={{ paddingVertical:7 }}>{dateText(item.date,true)}</Txt> : null}<Panel><Entry entry={item} last/></Panel></View>}/>;
}

export function Accounts({ route }) {
  const { state, open } = useApp();
  const values = portfolio(state);
  const categories = [values.cash,values.cards,values.savings,values.loans,values.unknown.length ? null : values.investments];
  const [direction, setDirection] = useRemembered('loan-direction','Borrowed');
  const [settled, setSettled] = useRemembered('show-settled',false);
  const group = route.group;
  const accounts = state.accounts.filter(a => !a.archived && (!group || groupOf(a) === group) &&
    (group !== 'Loans' || a.direction === direction && (settled || values.totals[a.id] > 0)));
  return <>
    <Btn primary icon="plus" onPress={() => open({ name:'Instrument', kind:group === 'Loans' ? 'Personal loan' : undefined,direction })}>{group === 'Loans' ? 'Add loan' : 'Add account'}</Btn>
    {group === 'Loans' && <>
      <Segments values={[[ 'Borrowed','I owe' ],['Lent','Owed to me']]} selected={direction} change={setDirection}/>
      <Hero label={direction === 'Borrowed' ? 'I owe' : 'Owed to me'} value={direction === 'Borrowed' ? values.loans : values.receivable}/>
      <Btn onPress={() => setSettled(!settled)}>{settled ? 'Hide settled' : 'Show settled'}</Btn>
    </>}
    {!group ? <Panel>{Object.keys(groups).map((title,index,a) => <Row key={title} title={title} icon={title}
      sub={state.accounts.filter(account => !account.archived && groupOf(account) === title).length + ' accounts · ' +
        ['Available cash','Credit owed','Savings held','I owe','Market value'][index]}
      value={categories[index]} last={index === a.length-1} onPress={() => open({ name:'Accounts',group:title })}/>)}
      <Row title="Owed to me" value={values.receivable} last onPress={() => open({ name:'Accounts',group:'Loans' })}/></Panel> :
      accounts.length ? <Panel>{accounts.map((account,index) => <Row key={account.id} title={account.name}
        sub={account.kind + (isLoan(account) ? ' · ' + dateText(account.due) : '')}
        value={account.kind === 'Debit card' ? undefined : values.holdings[account.id] ? values.holdings[account.id].market : values.totals[account.id]}
        status={isLoan(account) && !values.totals[account.id] ? 'Settled' : undefined} icon={group}
        last={index === accounts.length-1} onPress={() => open({ name:'Account',id:account.id })}/>)}</Panel> : <Empty title="No accounts in this group"/>}
  </>;
}

export function Insights({ route }) {
  const { state, open, prefs, theme, width } = useApp();
  const [view,setView] = useRemembered('report-view',route.view || 'flow');
  const [future,setFuture] = useRemembered('report-forecast',false);
  const [selected,setSelected] = useRemembered('report-month',2);
  const [table,setTable] = useRemembered('report-table',false);
  const [details,setDetails] = useRemembered('report-calculations',false);
  const { periods, shortfall, projected } = report(state,future);
  const current = periods[selected];
  const show = row => view === 'flow' ? row.expense : view === 'net' && row.unknown.length ? null : row[view];
  const values = periods.flatMap(row => view === 'flow' ? [row.income,row.expense] : [show(row)]).filter(v => v != null);
  const min = Math.min(0,...values), max = Math.max(1,...values);
  const x = i => 50 + i * 100, y = value => 10 + 150 * (max-value)/(max-min);
  const points = periods.map((row,index) => show(row) == null ? null : [x(index),y(show(row))]);
  const spending = new Map();
  for(const entry of current.entries) {
    const { expense } = flow(state,entry);
    if(expense) spending.set(entry.category,(spending.get(entry.category)||0)+expense);
  }
  return <>
    <Segments values={[[ 'flow','Income & spending' ],['cash','Cash outlook'],['net','Net worth']]} selected={view} change={setView}/>
    <Segments values={[[false,'Recorded'],[true,'Forecast']]} selected={future} change={value => {setFuture(value);setSelected(value ? 0 : 2);}}/>
    {future && !projected.length ? <Empty title="No planned entries" action="Add planned entry" onPress={() => open({ name:'Editor',patch:{status:'Planned',date:months(state.today,1)} })}/> :
      <><Hero label={view === 'flow' ? 'Spending' : view === 'net' ? 'Net worth' : 'Ending cash'}
        value={show(current)} note={dateText(current.start) + ' – ' + dateText(current.end) + (future ? ' · Estimate' : ' · Recorded')}/>
      {prefs.hidden ? <Empty title="Amounts are hidden"/> : <Panel style={{padding:10,gap:8}}>
        <Btn onPress={() => setTable(!table)}>{table ? 'View as chart' : 'View as table'}</Btn>
        {table ? periods.map(row => <Row key={row.start} title={monthText(row.start.slice(0,7))} value={show(row)}/>) :
          <Svg accessible={false} viewBox="0 0 300 172" width="100%" height={width >= 750 ? 250 : 180}>
            <Line x1="0" y1={y(0)} x2="300" y2={y(0)} stroke={theme.outline}/>
            {view === 'flow' ? periods.map((row,i) => <React.Fragment key={row.start}>{['income','expense'].map((key,k) =>
              <Rect key={key} x={x(i)-21+k*23} y={y(row[key])} width="20" height={y(0)-y(row[key])} rx="3"
                fill={future ? 'none' : k ? theme.comparison : theme.accent} stroke={k ? theme.comparison : theme.accent} strokeWidth="2" strokeDasharray={future ? '4 3' : undefined}/>)}</React.Fragment>) :
              <>{points.map((point,i) => i > 0 && point && points[i-1] && <Polyline key={i} points={points[i-1].join(',')+' '+point.join(',')}
                fill="none" stroke={theme.accent} strokeWidth="3" strokeDasharray={future ? '5 4' : undefined}/>)}
              {points.map((point,i) => point && <Circle key={i} cx={point[0]} cy={point[1]} r={i === selected ? 6 : 4} fill={theme.accent}/>)}</>}
          </Svg>}
        <Segments values={periods.map((row,i) => [i,dateText(row.start).split(' ').at(-1)])} selected={selected} change={setSelected}/>
        {view === 'flow' && <Row title={future ? 'Estimated income' : 'Income'} value={current.income} last/>}
      </Panel>}</>}
    {future && shortfall && <Txt color={theme.danger} weight={600}>Projected cash shortfall · {dateText(shortfall.date,true)}</Txt>}
    {view === 'flow' && <Section title="Spending by category"><Panel>{spending.size ? [...spending].sort((a,b) => b[1]-a[1]).map(([key,value]) =>
      <Row key={key || 'charges'} title={byId(state.categories,key)?.name || 'Interest and charges'} value={value}
        onPress={!future && key ? () => open({ name:'Activity',month:current.start.slice(0,7),filter:{category:key} }) : undefined}/>) : <Row title="No spending in this period" last/>}</Panel></Section>}
    {view === 'net' && <Section title="Assets and debts"><Panel>{[['Cash and banks','cash'],['Savings held','savings'],['Investments','investments'],
      ['Owed to me','receivable'],['Card debt','cards'],['I owe','loans']].map(([label,key]) => <Row key={key} title={label} value={current[key] * (['cards','loans'].includes(key) ? -1 : 1)}/>)}
      {!!current.unknown.length && <Row title="Valuation incomplete" sub={current.unknown.join(', ')}/>}</Panel></Section>}
    <Btn onPress={() => setDetails(!details)}>{details ? 'Hide calculations' : 'How calculated'}</Btn>
    {details && <Panel style={{padding:12}}><Txt>{view === 'flow' ? 'Income and spending include interest. Transfers and principal stay outside these totals.' :
      view === 'cash' ? 'Cash and bank balances plus receipts less scheduled outflows.' : 'Assets plus valued investments and receivables, less card debt and loan principal.'}</Txt>
      {future && <Txt>Estimates use unpaid schedules and manual plans. Latest recorded prices stay constant.</Txt>}
      {view === 'net' && Object.entries(current.holdings).map(([key,holding]) => <Row key={key} title={byId(state.accounts,key)?.name}
        sub={holding.price ? 'Price dated ' + dateText(holding.price.date,true) : 'Price needed'}/>)}
      {current.entries.map(entry => byId(state.entries,entry.id) ? <Entry key={entry.id} entry={entry}/> :
        <Row title={entry.label || entry.type} key={entry.id} sub={dateText(entry.date)} value={entry.amount} status="Estimated"
          onPress={entry.event?.startsWith('repeat-') ? () => open({name:'Editor',patch:paymentDraft(entry,state.today)}) : undefined}/>)}</Panel>}
    {future && <Btn onPress={() => open({ name:'Editor',patch:{status:'Planned',date:months(state.today,1)} })}>Add planned entry</Btn>}
    {route.ad && <Panel style={{padding:12}}><Txt size={12} color={theme.secondary}>Advertisement · Demo</Txt><Txt weight={600}>Notebook Studio</Txt><Txt>Fictional stationery placement</Txt></Panel>}
  </>;
}

export function Settings() {
  const { prefs, setPrefs, theme, open } = useApp();
  return <>
    <Section title="Appearance"><Segments values={[[ 'system','System' ],[ 'light','Light' ],[ 'dark','Dark' ]]}
      selected={prefs.theme} change={value => setPrefs({ ...prefs,theme:value })}/></Section>
    <Section title="Privacy"><Panel style={{padding:10,flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}>
      <Txt>Hide amounts</Txt><Switch value={prefs.hidden} accessibilityLabel="Hide amounts" trackColor={{true:theme.accent}}
        onValueChange={value => setPrefs({ ...prefs,hidden:value })}/></Panel></Section>
    <Section title="Categories"><Btn onPress={() => open({name:'Categories'})}>Manage categories</Btn></Section>
    <Section title="About demo data"><Panel style={{padding:12,gap:8}}><Txt>Fictional entries reset on restart. Appearance and privacy preferences stay on this device.</Txt>
      <Txt>All features are free. The advertisement preview is a static sample.</Txt><Btn onPress={() => open({ name:'Insights', ad:true })}>Preview sample ad</Btn></Panel></Section>
  </>;
}

