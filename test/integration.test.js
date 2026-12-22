const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();

// Keep all queries, including BEGIN/COMMIT, on the same in-memory session.
const pool = require('../config/db');
pool.query = (sql, params) => db.query(sql, params);
pool.connect = async () => ({ query: pool.query, release() {} });
process.env.JWT_SECRET = 'isolated-test-only';
const app = require('../server');
const { generateToken } = require('../utils/jwt');
let server, base;
before(async () => {
  const sql = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replaceAll('\r\n','\n');
  assert.ok(sql('init_db.sql').endsWith(sql('operations.sql')));
  for (const file of ['init_db.sql', 'operations.sql']) await db.exec(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  server?.close();
  await db.close();
});

test('contact returns a persisted reference and rejects incomplete forms', async () => {
  const send = data => fetch(base + '/api/form/contact', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  assert.equal((await send({})).status, 400);
  const response = await send({ full_name: 'Test Person', email: 'test@example.com',
    phone_number: '9876543210', message: 'Contact me please' });
  const result = await response.json();
  assert.equal(response.status, 201, result.message);
  assert.equal(result.data.message_id, 'KBLQ1');
  assert.equal((await db.query('SELECT message_id FROM first_contact')).rows.length, 1);
});

test('career form persists the resume only for valid submissions', async () => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ job: 'Operations', full_name: 'Test Person',
    phone_number: '9876543210', email: 'test@example.com', referral_source: 'google' })) {
    data.append(key, value);
  }
  const submit = () => fetch(base + '/api/form/career', { method: 'POST', body: data });
  assert.equal((await submit()).status, 400);
  data.append('resume', new Blob(['%PDF-1.4 test']), 'resume.pdf');
  const response = await submit();
  assert.equal(response.status, 201);
  const { data: { id } } = await response.json();
  const saved = await db.query('SELECT resume FROM job_applications WHERE id=$1', [id]);
  assert.equal(Buffer.from(saved.rows[0].resume).toString(), '%PDF-1.4 test');
});

test('customer login, recharge, order debit, insufficient balance rollback and refund', async () => {
  const register = require('../models/Auth/customer/customer-register');
  const login = require('../models/Auth/customer/customer-login');
  const recharge = require('../models/WalletManager/wallet-manager-manual-recharge');
  const orders = require('../models/OrderManager/order-manager-register');
  const refunds = require('../models/OrderManager/order-manager-delete');
  const credentials = { email: 'sample@example.com', password: 'example-only' };
  const { customer_id } = await register.register({
    ...credentials, first_name: 'Sample', last_name: 'Person', mobile_number: '9876543210',
    alternate_number: '9876543211', company_name: 'Example', first_line_address: 'One',
    second_line_address: 'Two', city: 'Mumbai', state: 'Maharashtra', pin_code: 400001,
    status_remarks: 'New'
  });
  assert.equal((await login.loginWithEmail(credentials)).id, customer_id);
  assert.equal((await db.query('SELECT customer_id FROM od_limit_manager')).rows[0].customer_id, customer_id);
  const balance = async () => Number((await db.query('SELECT wallet_balance FROM customers')).rows[0].wallet_balance);
  const request = await recharge.createRechargeRequest({ amount: 500, screenshot: 'example.png' }, customer_id);
  await recharge.handleRechargeRequest(request.request_id, 'approve', 'example-ref');
  assert.equal(await balance(), 500);
  const order = await orders.createOrder({ customer_id, final_payable: 200 });
  assert.equal(await balance(), 300);
  await assert.rejects(orders.createOrder({ customer_id, final_payable: 400 }), /Insufficient/);
  assert.equal(await balance(), 300);
  await refunds.deleteOrder(order.order_id);
  assert.equal(await balance(), 500);
  const entries = await db.query('SELECT central_balance FROM wallet_manager ORDER BY serial_number');
  assert.deepEqual(entries.rows.map(row => Number(row.central_balance)), [500, 300, 500]);
});

test('private uploads reject anonymous requests and non-admin users', async () => {
  const url = base + '/api/admin/uploads/example.png';
  assert.equal((await fetch(url)).status, 401);
  const token = generateToken({ role: 'customer' });
  assert.equal((await fetch(url, { headers: { Authorization: 'Bearer ' + token } })).status, 403);
});

test('time windows, dynamic pricing and banking details can be stored', async () => {
  const windows = require('../models/TimeWindow/time-window-register');
  const pricing = require('../models/DynamicPriceManager/dynamic-price-manger-register');
  const banks = require('../models/WalletManager/wallet-manager-banking-details');
  await windows.registerTimeWindow({ branch_id: 'DC1', dc_name: 'Test', max_order_time: '16:00' });
  await pricing.createDynamicPrice({ base_fare_per_kg: 5, cod_ranges: [], status: 'active' });
  await banks.createBankingDetails({ bank_name: 'Test bank', primary_status: true });
  for (const table of ['time_windows', 'sdd_dynamic_pricing', 'banking_details']) {
    assert.equal((await db.query('SELECT * FROM ' + table)).rows.length, 1);
  }
});

test('initial admin can sign in and register staff, and public registration is closed', async () => {
  Object.assign(process.env, {
    ADMIN_FIRST_NAME: 'Test', ADMIN_LAST_NAME: 'Admin', ADMIN_EMAIL: 'admin@example.com',
    ADMIN_MOBILE: '9123456789', ADMIN_PASSWORD: 'test-password',
  });
  const createAdmin = require('../create-admin');
  await createAdmin();
  await assert.rejects(createAdmin(), /already exists/);
  const url = base + '/api/auth/employee';
  assert.equal((await fetch(url + '/register', { method: 'POST' })).status, 401);
  const login = await fetch(url + '/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.com', password: 'test-password' }),
  });
  assert.equal(login.status, 200);
  const headers = { Authorization: 'Bearer ' + (await login.json()).data.token };
  assert.equal((await fetch(url + '/me', { headers })).status, 200);
  const body = new FormData();
  for (const [key, value] of Object.entries({
    first_name: 'Test', last_name: 'Staff', email: 'staff@example.com', mobile_number: '9123456788',
    designation: 'Executive', department: 'HR', password: 'test-password', app_roles: 'staff',
    reporting_manager: '', status_remarks: '', status: 'Active',
  })) body.append(key, value);
  body.append('pan_front', new Blob(['sample']), 'sample.png');
  const response = await fetch(url + '/register', { method: 'POST', headers, body });
  assert.equal(response.status, 201, await response.text());
});

test('legacy upgrade preserves contacts and initializes limits for existing customers', async () => {
  const legacy = new PGlite();
  try {
    await legacy.exec(`
      CREATE TABLE approle (name text primary key);
      CREATE TABLE customers (customer_id text primary key, phone_number bigint);
      INSERT INTO customers VALUES ('KBU1', 9876543210);
      ALTER TABLE customers ADD COLUMN alternate_number TEXT, ADD COLUMN company_name TEXT, ADD COLUMN first_line_address TEXT, ADD COLUMN second_line_address TEXT, ADD COLUMN state TEXT, ADD COLUMN city TEXT, ADD COLUMN pin_code TEXT, ADD COLUMN status_remarks TEXT;
      CREATE TABLE first_contact (message_id uuid primary key default gen_random_uuid());
      INSERT INTO first_contact DEFAULT VALUES;
      CREATE TABLE vendors (vendor_id text);
      CREATE TABLE employees (designation text CHECK (designation IN ('Manager','Executive')));
      CREATE TABLE place_manager (place_id text, company_name text, contact_person_name text, contact_person_mobile text);
      CREATE TABLE wallet_manager (transaction_type text CHECK (transaction_type IN ('Order Charge','Admin Allocated Balance')));
    `);
    const id = (await legacy.query('SELECT message_id FROM first_contact')).rows[0].message_id;
    await legacy.exec(fs.readFileSync(path.join(__dirname, '../upgrade_legacy.sql'), 'utf8'));
    assert.equal((await legacy.query('SELECT message_id FROM first_contact')).rows[0].message_id, id);
    assert.equal((await legacy.query('SELECT customer_id FROM od_limit_manager')).rows[0].customer_id, 'KBU1');
    assert.equal((await legacy.query('SELECT mobile_number FROM customers')).rows[0].mobile_number, 9876543210);
  } finally {
    await legacy.close();
  }
});

test('customer signup accepts the dashboard multipart fields and supports login', async () => {
  for (const code of ['1234', null]) {
    const suffix = code ? '1' : '2';
    const email = 'signup' + suffix + '@example.com';
    const password = 'test-only-password';
    const body = new FormData();
    for (const [key, value] of Object.entries({
      first_name: 'Sample', last_name: 'Customer', mobile_number: '900000000' + suffix, email, password,
    })) body.append(key, value);
    if (code) body.append('reference_code', code);
    const url = base + '/api/auth/customer';
    const response = await fetch(url + '/register', { method: 'POST', body });
    const result = await response.json();
    assert.equal(response.status, 201, result.message);
    const customerId = result.data.customer.customer_id;
    const saved = await db.query(
      'SELECT reference_code, alternate_number, pin_code FROM customers WHERE customer_id = $1', [customerId]
    );
    assert.deepEqual(saved.rows[0], { reference_code: code, alternate_number: null, pin_code: null });
    const login = await fetch(url + '/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).data.customer.id, customerId);
  }
});
test('protected contact list requires an authorized role', async () => {
  const url = base + '/api/form/contact';
  assert.equal((await fetch(url)).status, 401);
  const id = (await db.query("SELECT id FROM employees WHERE app_roles='admin'")).rows[0].id;
  const get = role => fetch(url, { headers: { Authorization: 'Bearer ' + generateToken({ role, id }) } });
  assert.equal((await get('customer')).status, 403);
  assert.equal((await get('admin')).status, 200);
});


async function workspace(path,token,method='GET',body,expected=200) {
  const response=await fetch(base+'/api/workspace/'+path,{
    method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:body===undefined?undefined:JSON.stringify(body),
  });
  const text=await response.text();
  assert.equal(response.status,expected,method+' '+path+': '+text.slice(0,200));
  return expected===200?JSON.parse(text).data:null;
}
async function employeeToken(role='admin'){
  const id=(await db.query('SELECT id FROM employees WHERE app_roles=$1',[role])).rows[0].id;
  return generateToken({role,id});
}

test('all workspace forms validate, persist, reject stale edits and archive',async()=>{
  const token=await employeeToken();
  const { catalog, services }=require('../modules/workspace/catalog');
  const example={text:'Example',date:'2026-12-10',time:'11:00',month:'2026-12',note:'Sample note',url:'https://example.com',
    email:'demo@example.com',service:Object.keys(services)[0]};
  for(const spec of Object.values(catalog)){
    const path='records/'+spec.kind;
    const fields=Object.fromEntries(spec.fields.map(f=>[f.name,example[f.type]??2]));
    const row=await workspace(path,token,'POST',{fields});
    const page=await workspace(path,token);
    assert.equal(page.rows[0].id,row.id);
    const update={fields,status:spec.stages.at(-1),revision:row.revision};
    const edited=await workspace(path+'/'+row.id,token,'PUT',update);
    assert.equal(edited.revision,2);
    await workspace(path+'/'+row.id,token,'PUT',update,409);
    await workspace(path+'/'+row.id,token,'PUT',{...update,archived:true,revision:2});
    assert.equal((await workspace(path,token)).rows.length,0);
    assert.equal((await workspace(path+'?archived=true',token)).rows[0].id,row.id);
  }
  for(const key of ['overview','list/staff','list/ledger','list/activity','list/applications','list/drivers','list/vendors',
    'reports/Finance','reports/Sales','reports/Marketing','reports/People'])await workspace(key,token);
  await workspace('records/expenses',token,'POST',{fields:{}},400);
});

test('customer support is private, support replies and employee scopes persist',async()=>{
  const admin=await employeeToken();
  const staff=await employeeToken('staff');
  const customer=generateToken({role:'customer',id:'KBU1'});
  const other=generateToken({role:'customer',id:'KBU2'});
  const ticket=await workspace('records/tickets',customer,'POST',{fields:{Subject:'Delivery',Category:'Late',Description:'Update please'}});
  assert.equal((await workspace('records/tickets',other)).rows.length,0);
  const answer={revision:1,status:'Resolved',fields:{...ticket.fields,Reply:'Arrived'}};
  await workspace('records/tickets/'+ticket.id,customer,'PUT',answer,403);
  await workspace('records/tickets/'+ticket.id,admin,'PUT',answer);
  assert.equal((await workspace('records/tickets',customer)).rows[0].fields.Reply,'Arrived');
  await workspace('overview',staff,'GET',undefined,403);
  await workspace('records/payroll',staff,'GET',undefined,403);
  await workspace('records/leads',staff,'POST',{fields:{Company:'Local',Contact:'Test',Phone:'1234567890'}});
  assert.equal((await workspace('records/leads',admin)).rows.length,1);
});

test('vendor and driver registration, fleet assignment, booking, dispatch and delivery tracking',async()=>{
  async function register(role,digit){
    const form=new FormData();
    for(const [k,v] of Object.entries({first_name:'Company',last_name:'Test',mobile_number:'923456789'+digit,
      email:role+'@example.com',password:'local-test-only'}))form.append(k,v);
    const response=await fetch(base+'/api/auth/'+role+'/register',{method:'POST',body:form});
    const result=await response.json();
    assert.equal(response.status,201,result.message);
    return result.data;
  }
  const admin=await employeeToken();
  const vendor=await register('vendor',1);
  const driver=await register('driver',2);
  const client=generateToken({role:'customer',id:'KBU1'});
  const another=generateToken({role:'customer',id:'KBU2'});
  await workspace('drivers/'+driver.driver.id,admin,'PATCH',{vendor:vendor.vendor.vendor_id,status:'Approved'});
  assert.equal((await workspace('fleet',vendor.token)).length,1);
  const order=await workspace('dispatch',admin,'POST',{customer:'KBU1',service:'intercity-fullload',pickup:'Mumbai',destination:'Pune',
    date:'2026-12-21',units:2,weight:40,amount:600});
  const path='dispatch/'+order.order_id;
  assert.equal((await workspace('dispatch',another)).orders.length,0);
  assert.equal((await workspace('dispatch',driver.token)).orders.length,0);
  await workspace(path,admin,'PATCH',{previous:'Booked',stage:'Assigned',driver:driver.driver.id});
  assert.equal((await workspace('dispatch',vendor.token)).orders[0].order_id,order.order_id);
  await workspace(path,driver.token,'PATCH',{previous:'Assigned',stage:'Delivered'},409);
  let previous='Assigned';
  for(const stage of ['Picked up','In transit','Delivered']){
    await workspace(path,driver.token,'PATCH',{previous,stage});
    previous=stage;
  }
  const tracked=(await workspace('dispatch',client)).orders[0];
  assert.equal(tracked.events.length,5);
  assert.equal(tracked.stage,'Delivered');
  assert.equal((await workspace('fleet',vendor.token))[0].total_deliveries,1);
  assert.equal(Number((await db.query("SELECT wallet_balance FROM customers WHERE customer_id='KBU1'")).rows[0].wallet_balance),500);
});

test('recovery codes require review and expire on use',async()=>{
  const admin=await employeeToken();
  await workspace('recovery/request','','POST',{type:'customer',email:'sample@example.com'});
  const [row]=await workspace('recovery',admin);
  const path='recovery/'+row.id+'/issue';
  await workspace(path,admin,'POST',{verified:false},400);
  const code=await workspace(path,admin,'POST',{verified:true});
  const body={code,password:'new-local-test-password'};
  await workspace('recovery/complete','','POST',body);
  await workspace('recovery/complete','','POST',body,400);
});

test('service booking prices are recalculated before wallet debit and coupon expiry is enforced',async()=>{
  const admin=await employeeToken();
  const token=generateToken({role:'customer',id:'KBU1'});
  const service='intracity-rental';
  await workspace('records/rates',admin,'POST',{fields:{Service:service,'Base fare':50,'Per kg':5,Minimum:60},status:'Active'});
  const fields={Code:'WELCOME','Minimum spend':80,'Discount percent':10,Expiry:'2099-01-01'};
  await workspace('records/coupons',admin,'POST',{fields,status:'Active'});
  await workspace('records/coupons',admin,'POST',{fields:{...fields,Code:'OLD',Expiry:'2001-01-01'},status:'Active'});
  const order={service,weight:10,units:2,commodity:'Tools',pickup:'Depot',destination:'Market',date:'2098-01-01',code:'WELCOME'};
  await workspace('booking/quote',token,'POST',{...order,code:'OLD'},400);
  await workspace('booking/quote',token,'POST',{...order,weight:1},400);
  const quote=await workspace('booking/quote',token,'POST',order);
  assert.deepEqual(quote,{subtotal:100,discount:10,total:90});
  await workspace('booking',token,'POST',{...order,total:1},409);
  const saved=await workspace('booking',token,'POST',{...order,total:90});
  assert.equal(saved.service,service);
  assert.equal(saved.pickup_label,'Depot');
  assert.equal(Number((await db.query("SELECT wallet_balance FROM customers WHERE customer_id='KBU1'")).rows[0].wallet_balance),410);
});

test('payment images require sign-in and receipts are restricted to their owner', async t => {
  const file = 'screenshot-' + Date.now() + '-' + process.pid + '.png';
  const target = path.join('uploads',file);
  fs.mkdirSync('uploads',{recursive:true});
  fs.writeFileSync(target,'fixture',{flag:'wx'});
  t.after(() => fs.unlinkSync(target));
  await db.query("INSERT INTO manual_recharge_requests(request_id,customer_id,amount,screenshot) VALUES ('test-receipt','KBU1',1,$1)", [target]);
  const url = base + '/api/wallet-manager/images/receipt/test-receipt';
  const get = id => fetch(url,{headers:{Authorization:'Bearer '+generateToken({role:'customer',id})}});
  assert.equal((await fetch(url)).status,401);
  assert.equal((await get('KBU2')).status,404);
  assert.equal(await (await get('KBU1')).text(),'fixture');
});
