const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { authMiddleware } = require('../../utils/authMiddleware');
const { pool, check, parse, endpoint, change, actor, Joi } = require('./common');
const { catalog, sales } = require('./catalog');
const roles = ['admin','customer','sdddriver','driver','vendor', ...sales];
router.use('/recovery',require('./recovery'));
router.use(authMiddleware(roles));
router.use((req,res,next) => {
  res.set('Cache-Control','no-store');
  if (!req.user.id) return res.sendStatus(401);
  next();
});
router.use('/records',require('./records'));
router.use('/dispatch',require('./dispatch'));
router.use('/booking',require('./booking').router);

router.get('/reports/:group',endpoint(async req => {
  const group = req.params.group;
  const admin = req.user.role === 'admin';
  const kinds = Object.keys(catalog).filter(key => {
    const item = catalog[key];
    return item.group === group && (admin || item.roles?.includes(req.user.role));
  });
  check(kinds.length,'Report unavailable.',403);
  const rows = (await pool.query(`SELECT id,kind,fields,status,created_at FROM work_records
    WHERE NOT archived AND kind=ANY($1::text[]) AND ($2::boolean OR owner_id=$3)
    ORDER BY created_at DESC`,[kinds,admin,actor(req.user)])).rows;
  return { rows, labels: Object.fromEntries(kinds.map(k => [k,catalog[k].title])) };
}));

router.get('/fleet',endpoint(async req => {
  check(req.user.role === 'vendor','Vendor only.',403);
  return (await pool.query('SELECT driver_id,full_name,mobile_number,status,total_deliveries FROM drivers WHERE vendor_code=$1 ORDER BY full_name',[req.user.id])).rows;
}));

const accounts = {
  vendor:['vendors','vendor_id'],customer:['customers','customer_id'],
  sdddriver:['drivers','id'],driver:['drivers','id'],
};
router.post('/password',endpoint(async req => {
  const { current, password } = parse(Joi.object({
    current: Joi.string().required(), password:Joi.string().min(8).max(72).required(),
  }).required(),req.body);
  const [table,key] = accounts[req.user.role] || ['employees','id'];
  const row = (await pool.query(`SELECT password FROM ${table} WHERE ${key}=$1`,[req.user.id])).rows[0];
  check(row && await bcrypt.compare(current,row.password),'Incorrect current password.');
  check(current !== password,'Choose a different password.');
  const hash = await bcrypt.hash(password,10);
  await change(req.user,'Password changed',table,async client => (await client.query(
    `UPDATE ${table} SET password=$1 WHERE ${key}=$2 AND password=$3 RETURNING ${key} AS id`,[hash,req.user.id,row.password])).rows[0]);
  return true;
}));

router.use((req,res,next)=>req.user.role==='admin'?next():res.sendStatus(403));
router.get('/overview',endpoint(async () => {
  const totals = (await pool.query(`SELECT
    (SELECT COUNT(*) FROM orders) AS orders,
    (SELECT COUNT(*) FROM orders WHERE stage='Delivered') AS delivered,
    (SELECT COUNT(*) FROM drivers WHERE status='Approved') AS drivers,
    (SELECT COUNT(*) FROM customers) AS customers,
    (SELECT COUNT(*) FROM manual_recharge_requests WHERE status='Pending') AS payments,
    (SELECT COUNT(*) FROM work_records WHERE kind='tickets' AND NOT archived AND status NOT IN ('Closed','Resolved')) AS tickets,
    (SELECT COUNT(*) FROM job_applications WHERE stage='Received') AS candidates,
    (SELECT COUNT(*) FROM first_contact WHERE status='New Query') AS enquiries`)).rows[0];
  const recent = (await pool.query(`SELECT order_id,service,stage,full_name,final_payable,orders.created_at
    FROM orders JOIN customers USING(customer_id) ORDER BY orders.created_at DESC LIMIT 10`)).rows;
  return { totals, recent };
}));

const queries = {
  applications:'SELECT id,full_name,job,email,phone_number,referral_source,stage,review_note,resume_name,created_at FROM job_applications ORDER BY created_at DESC',
  staff:'SELECT id,employee_id,full_name,email,department,designation,app_roles,status FROM employees ORDER BY full_name',
  activity:'SELECT * FROM activity_log ORDER BY id DESC LIMIT 1000',
  ledger:'SELECT transaction_id,customer_id,transaction_date::text,transaction_type,credit_debit,amount,user_wallet_balance,remarks FROM wallet_manager ORDER BY serial_number DESC',
  drivers:'SELECT id,driver_id,full_name,vendor_code,status FROM drivers ORDER BY full_name',
  vendors:'SELECT vendor_id,full_name,business_name FROM vendors ORDER BY full_name',
};
router.get('/list/:name',endpoint(async req => {
  check(Object.hasOwn(queries,req.params.name),'Unknown directory.',404);
  return (await pool.query(queries[req.params.name])).rows;
}));
router.get('/applications/:id/resume',endpoint(async (req,res) => {
  const id = parse(Joi.string().uuid(),req.params.id);
  const row = (await pool.query('SELECT resume,resume_name FROM job_applications WHERE id=$1',[id])).rows[0];
  check(row,'Application not found.',404);
  const ext = row.resume_name.match(/\.(pdf|docx?)$/i)?.[1] || 'bin';
  res.attachment('resume-'+id+'.'+ext).type('application/octet-stream').send(Buffer.from(row.resume));
}));
router.patch('/applications/:id',endpoint(async req => {
  const {stage,note} = parse(Joi.object({
    stage:Joi.string().valid('Received','Shortlisted','Interview','Hired','Declined').required(),
    note:Joi.string().max(2000).allow(''),
  }).required(),req.body);
  return change(req.user,stage,'applications',async client => (await client.query(
    'UPDATE job_applications SET stage=$1,review_note=$2 WHERE id=$3 RETURNING id,stage',[stage,note,req.params.id])).rows[0]);
}));
router.patch('/drivers/:id',endpoint(async req => {
  const {vendor,status} = parse(Joi.object({
    vendor:Joi.string().allow('').required(),status:Joi.string().valid('Approved','New','Hold','Suspended','Blacklisted').required()
  }).required(),req.body);
  return change(req.user,'Updated','drivers',async client => (await client.query(
    `UPDATE drivers SET vendor_code=$1,vendor_name=(SELECT COALESCE(business_name,full_name) FROM vendors WHERE vendor_id=$1),
      status=$2 WHERE id=$3 RETURNING id`,[vendor || null,status,req.params.id])).rows[0]);
}));
router.patch('/staff/:id',endpoint(async req => {
  check(req.user.id !== req.params.id,'Another administrator must edit your access.');
  const {role,status} = parse(Joi.object({
    role:Joi.string().valid('admin',...sales).required(),
    status:Joi.string().valid('Active','Suspended','Terminated').required(),
  }).required(),req.body);
  return change(req.user,'Access updated','staff',async client => (await client.query(
    'UPDATE employees SET app_roles=$1,status=$2 WHERE id=$3 RETURNING id',[role,status,req.params.id])).rows[0]);
}));
module.exports = router;
