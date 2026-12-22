import test from 'node:test';
import assert from 'node:assert/strict';
import { demo } from '../shared/demo.js';
import { balances, emiDetails, flow, loanSchedule, scheduledLoan, obligations, portfolio, report } from '../shared/ledger.js';
import { reverseEntry, saveCategory, saveEmi, saveInstrument, savePrice, saveTransaction } from '../shared/actions.js';
import { money } from '../shared/money.js';

const BDT = amount => amount * 100;
const cash = (id, opening = 0, kind = 'Bank') => ({ id, opening:BDT(opening), kind, name:id, date:'2025-04-01' });
const clean = (accounts = [cash('bank', 5000)]) => ({ today:demo.today, accounts, entries:[], categories:demo.categories, emis:[] });
const log = (state, type, amount, patch = {}, id) => saveTransaction(state, {type,amount:String(amount),date:state.today,account:'bank',...patch},id).state;
const moneyFlow = state => state.entries.filter(e => !e.planned && !e.reversed)
  .reduce((total,e) => { const next = flow(state,e); return [total[0]+next.income,total[1]+next.expense]; },[0,0]);
const loan = (state, name, direction, amount, key = 'loan') => saveInstrument(state,{
  name,kind:'Personal loan',direction,opening:String(amount),date:state.today,funding:'bank',existing:'New loan',
},key,key+'-opening').state;

test('S01 reconciles the four demo figures directly from posted rows', () => {
  const net = portfolio(demo);
  const due = obligations(demo,'2025-06-10').filter(event => !event.incoming);
  assert.deepEqual([net.cash, net.net, due.reduce((s,e) => s+e.remain,0), net.net-portfolio(demo,'2025-04-30').net],
    [84500,246800,12400,3200].map(BDT));
});

test('ACC-01 / TXN-01 debit spending and cash withdrawal', () => {
  let state = clean([cash('bank',5000),cash('wallet',0,'Cash'),{...cash('debit',0,'Debit card'),bank:'bank'}]);
  state = log(state,'Expense',300,{account:'debit',category:'cat-1'});
  state = log(state,'Transfer',1000,{to:'wallet'});
  assert.deepEqual(Object.values(balances(state)),[3700,1000,0].map(BDT));
  assert.deepEqual(moneyFlow(state),[0,BDT(300)]);
  assert.throws(() => log(state,'Transfer',1000,{to:'bank'}),/different destination/);
});

test('CRD-01 installment conversion counts one purchase and matches a posted payment', () => {
  const card = {...cash('card',0,'Credit card'),limit:BDT(10000),due:'2025-05-20',statement:0,closing:10};
  let state = log(clean([cash('bank',5000),card]),'Expense',3000,{account:'card',category:'cat-4'},'purchase');
  state = saveEmi(state,'purchase',{first:'2025-05-20',count:'3',principal:'3000',charges:'0'},'plan').state;
  const bill = obligations(state,'2025-05-20')[0];
  assert.equal(bill.remain,BDT(1000));
  state = log(state,'Payment',1000,{target:'card',event:bill.id});
  assert.equal(balances(state).card,BDT(2000));
  assert.equal(card.limit-balances(state).card,BDT(8000));
  assert.equal(moneyFlow(state)[1],BDT(3000));
  assert.equal(emiDetails(state,state.emis[0]).filter(e => e.remaining).length,2);
  assert.throws(() => saveEmi(state,'purchase',{first:'2025-05-20',count:'3',principal:'3000',charges:'0'}),/already has/);
});

test('CRD-01 merges two plans in a bill and apportions partial principal and charges', () => {
  const card = {...cash('card',0,'Credit card'),limit:BDT(10000),due:'2025-05-20',statement:0,closing:10};
  let state = clean([cash('bank',5000),card]);
  for (const key of ['one','two']) {
    state = log(state,'Expense',1000,{account:'card',category:'cat-4'},key);
    state = saveEmi(state,key,{first:'2025-05-20',count:'2',principal:'1000',charges:'20'},key+'-plan').state;
  }
  const bill = obligations(state,'2025-05-20')[0];
  assert.equal(bill.remain,BDT(1020));
  state = log(state,'Payment',510,{target:'card',event:bill.id,fees:'10'});
  assert.equal(obligations(state,'2025-05-20')[0].remain,BDT(510));
  assert.deepEqual(state.emis.map(plan => emiDetails(state,plan)[0].remaining),[0,BDT(510)]);
  assert.equal(moneyFlow(state)[1],BDT(2010));
});

test('CRD-01 capitalized EMI charges enter debt and spending once', () => {
  const card = {...cash('card',0,'Credit card'),limit:BDT(10000),due:'2025-05-20',statement:0,closing:10};
  let state = log(clean([cash('bank',5000),card]),'Expense',1000,{account:'card',category:'cat-4'},'purchase');
  state = saveEmi(state,'purchase',{first:'2025-05-20',count:'2',principal:'1000',charges:'20'},'plan').state;
  const bill = obligations(state,'2025-05-20')[0];
  state = log(state,'Capitalized charge',10,{target:'card',event:bill.id},'charge');
  assert.equal(balances(state).card,BDT(1010));
  assert.equal(obligations(state,'2025-05-20')[0].fees,0);
  assert.equal(obligations(state,'2025-05-20')[0].remain,BDT(510));
  state = log(state,'Payment',510,{target:'card',event:bill.id});
  assert.equal(balances(state).card,BDT(500));
  assert.equal(moneyFlow(state)[1],BDT(1010));
  assert.equal(obligations(state,'2025-05-20').length,0);
  assert.throws(() => reverseEntry(state,'charge'),/linked payments/);
});

test('SAV-01 upfront FD interest is received once and maturity returns principal', () => {
  let state = clean([cash('bank',20000)]);
  state = saveInstrument(state,{kind:'FD',name:'FD',institution:'Fictional Bank',date:state.today,opening:'10000',existing:'New deposit',
    maturity:'2025-06-12',timing:'Upfront',payout:'600',funding:'bank'},'fd','deposit').state;
  assert.deepEqual([balances(state).fd,balances(state).bank],[10000,10600].map(BDT));
  state = {...state,today:'2025-06-12'};
  const maturity = obligations(state,state.today).find(e => e.target === 'fd');
  assert.equal(maturity.amount,BDT(10000));
  state = log(state,'Maturity receipt',10000,{target:'fd',event:maturity.id});
  assert.deepEqual([balances(state).fd,balances(state).bank,...moneyFlow(state)],[0,20600,600,0].map(BDT));
});

test('SAV-01 / REP-01 an overdue DPS installment leaves posted balances alone', () => {
  let state = clean();
  state = saveInstrument(state,{kind:'DPS',name:'DPS',institution:'Bank',date:state.today,opening:'0',funding:'bank',
    maturity:'2025-11-01',first:'2025-05-12',frequency:'Monthly',installment:'500'},'dps').state;
  state = {...state,today:'2025-05-13'};
  assert.equal(obligations(state,state.today)[0].status,'Overdue');
  assert.deepEqual(Object.values(balances(state)),[5000,0].map(BDT));
});

test('LON-01 monthly declining balance uses exact rate and principal', () => {
  const schedule = loanSchedule({rate:1000000,payment:BDT(1000),count:2,scheduleMode:'Fixed principal',due:'2025-05-20'},BDT(2000));
  assert.deepEqual(schedule.rows.map(row => row.interest),[20,10].map(BDT));
  assert.equal(schedule.total,BDT(2030));
  assert.equal(schedule.rows.at(-1).closing,0);
  assert.match(loanSchedule({rate:1000000,payment:BDT(1),count:2,due:'2025-05-20'},BDT(2000)).problem,/does not cover/);
});

test('LON-01 partial scheduled payment leaves the remainder in the original period', () => {
  let state = saveInstrument(clean(),{kind:'Institutional loan',name:'Bank loan',date:demo.today,opening:'2000',
    existing:'Already in progress',due:'2025-05-20',rate:'1',count:'2',payment:'1000',scheduleMode:'Fixed principal',funding:'bank'},'debt').state;
  const first = obligations(state,'2025-05-20')[0];
  state = log(state,'Payment',500,{target:'debt',event:first.id});
  const remaining = scheduledLoan(state,state.accounts.at(-1));
  assert.deepEqual(remaining.rows.map(row => row.total),[520,1010].map(BDT));
  assert.equal(remaining.interest,BDT(30));
  assert.equal(remaining.rows.at(-1).closing,0);
});

test('LON-01 and LON-02 partial payments preserve income and net worth', () => {
  for(const direction of ['Borrowed','Lent']) {
    let state = loan(clean(),'Samira',direction,5000);
    state = log(state,'Payment',1200,{target:'loan'});
    state = log(state,'Payment',800,{target:'loan'});
    assert.equal(balances(state).loan,BDT(3000));
    assert.equal(portfolio(state).cash,BDT(direction === 'Lent' ? 2000 : 8000));
    assert.equal(portfolio(state).net,BDT(5000));
    assert.deepEqual(moneyFlow(state),[0,0]);
    assert.throws(() => log(state,'Payment',3100,{target:'loan'}),/remains/);
  }
});

test('LON-02 same nickname opposite directions, settlement, reversal and invalid earlier edit', () => {
  let state = loan(loan(clean(),'Samira','Borrowed',400,'debt'),'Samira','Lent',900,'receivable');
  state = log(state,'Payment',900,{target:'receivable'},'receipt');
  assert.equal(balances(state).receivable,0);
  const reopened = reverseEntry(state,'receipt');
  assert.equal(balances(reopened).receivable,BDT(900));
  assert.equal(balances(reopened).debt,BDT(400));
  assert.equal(portfolio(reopened).cash,BDT(4500));
  assert.throws(() => reverseEntry(reopened,'receipt'),/again/);
  let partial = log(reopened,'Payment',200,{target:'receivable',date:'2025-05-12'},'part');
  partial = log(partial,'Payment',700,{target:'receivable'},'final');
  assert.throws(() => log(partial,'Payment',300,{target:'receivable'},'part'),/remains|negative/);
  const interest = log(reopened,'Payment',250,{target:'receivable',interest:'50'});
  assert.equal(balances(interest).receivable,BDT(700));
  assert.equal(moneyFlow(interest)[0],BDT(50));
});

test('INV-01 manual price, backdating, and unrealized gain', () => {
  let state = clean();
  state = saveInstrument(state,{kind:'SIP',name:'Stock fund',date:'2025-04-01',opening:'0',funding:'bank',units:'0'},'sip').state;
  state = log(state,'Contribution',500,{target:'sip',units:'10'});
  state = log(state,'Contribution',300,{target:'sip',units:'5'});
  assert.equal(portfolio(state).holdings.sip.market,null);
  state = savePrice(state,'sip',{price:'60',date:state.today});
  state = savePrice(state,'sip',{price:'59',date:'2025-05-11'});
  const v = portfolio(state).holdings.sip;
  assert.deepEqual([v.cost,v.market,v.gain],[800,900,100].map(BDT));
  assert.equal(moneyFlow(state)[0],0);
});

test('REP-01 planned transactions and debt payment are counted once after confirming', () => {
  let state = saveInstrument(clean(),{kind:'Personal loan',name:'Lender',direction:'Borrowed',date:demo.today,opening:'1000',
    existing:'Already in progress',due:'2025-05-25',expected:'1000',funding:'bank'},'debt').state;
  state = log(state,'Income',2000,{date:'2025-05-23',category:'cat-6'});
  state = log(state,'Expense',800,{date:'2025-05-23',category:'cat-1'});
  const estimate = s => {const {cash,net,expense} = report(s,true).periods[0];return [cash,net,expense];};
  assert.deepEqual(estimate(state),[5200,5200,800].map(BDT));
  const event = obligations(state,'2025-05-25')[0];
  state = log(state,'Payment',1000,{target:'debt',event:event.id});
  assert.deepEqual(estimate(state),[5200,5200,800].map(BDT));
  assert.equal(obligations(state,'2025-05-25').length,0);
});

test('MAN-01 same submission id is idempotent and a failed edit is atomic', () => {
  let state = log(clean(),'Expense',100,{category:'cat-1'},'same');
  state = log(state,'Expense',100,{category:'cat-1'},'same');
  assert.equal(state.entries.length,1);
  const before = JSON.stringify(state);
  assert.throws(() => log(state,'Expense',100,{category:'missing'},'same'),/category/);
  assert.equal(JSON.stringify(state),before);
  assert.equal(money(BDT(-400001),{hidden:true}),'••••••');
  assert.throws(() => saveCategory(state,{name:' groceries ',type:'Expense'}),/already exists/);
});

