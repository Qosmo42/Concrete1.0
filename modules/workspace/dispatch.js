const { pool, check, parse, endpoint, actor, change, Joi } = require('./common');
const { services } = require('./catalog');
const router = require('express').Router();
const steps = {
  Booked: ['Assigned','Cancelled'], Assigned: ['Picked up','Booked','Cancelled'],
  'Picked up': ['In transit','Exception'], 'In transit': ['Delivered','Exception'],
  Exception: ['In transit','Returned'], Returned: [], Delivered: [], Cancelled: [],
};
const driverRoles = ['driver','sdddriver'];
const text = Joi.string().trim().max(250).required();
const event = (client, row, user, note) => client.query(
  'INSERT INTO delivery_events(order_id,stage,actor,note) VALUES($1,$2,$3,$4)',
  [row.order_id,row.stage,actor(user),note]);

router.get('/', endpoint(async ({ user }) => {
  const admin = user.role === 'admin';
  const driver = driverRoles.includes(user.role);
  check(admin || driver || user.role === 'customer' || user.role === 'vendor','Access denied.',403);
  const conditions = {customer:'o.customer_id=$1',vendor:'d.vendor_code=$1',driver:'o.driver_ref=$1',sdddriver:'o.driver_ref=$1'};
  const orders = await pool.query(`SELECT o.order_id, o.customer_id, o.service, o.stage, o.booking_source,
    COALESCE(o.pickup_label,p.company_name,o.pickup_place_id) AS pickup,
    COALESCE(o.drop_label,q.company_name,o.drop_place_id) AS destination,
    o.schedule_date::text, o.preferred_pickup_time,o.total_gross_weight,o.total_units,o.final_payable,
    o.cod_amount,o.cod_collection,o.pickup_note,o.drop_note, o.created_at,o.delivered_at,
    d.full_name AS driver, d.driver_id, c.full_name AS customer,
    COALESCE((SELECT json_agg(json_build_object('stage',stage,'at',created_at,'note',note) ORDER BY id)
      FROM delivery_events WHERE order_id=o.order_id),'[]') AS events
    FROM orders o JOIN customers c USING(customer_id)
    LEFT JOIN drivers d ON d.id=o.driver_ref
    LEFT JOIN place_manager p ON p.place_id=o.pickup_place_id
    LEFT JOIN place_manager q ON q.place_id=o.drop_place_id
    WHERE ${admin ? 'TRUE' : conditions[user.role]} ORDER BY o.created_at DESC`,admin ? [] : [user.id]);
  const options = {};
  if (admin) {
    options.customers = (await pool.query('SELECT customer_id,full_name FROM customers ORDER BY full_name')).rows;
    options.drivers = (await pool.query("SELECT id,driver_id,full_name FROM drivers WHERE status='Approved' ORDER BY full_name")).rows;
    options.rates = (await pool.query("SELECT fields FROM work_records WHERE kind='rates' AND NOT archived AND status='Active'")).rows.map(r => r.fields);
  }
  return { orders:orders.rows, services, steps, role:user.role, ...options };
}));

router.post('/', endpoint(async req => {
  check(req.user.role === 'admin', 'Admin only.',403);
  const data = parse(Joi.object({
    customer: text, service: Joi.string().valid(...Object.keys(services)).required(),
    pickup: text, destination: text, date: Joi.string().isoDate().required(),
    weight: Joi.number().positive().max(1e7).required(), units: Joi.number().integer().positive().max(1e6).required(),
    amount: Joi.number().min(0).max(1e9).precision(2).required(), note:Joi.string().trim().max(500).allow(''),
  }).required(),req.body);
  return change(req.user,'Booked','orders',async client => {
    check((await client.query('SELECT 1 FROM customers WHERE customer_id=$1',[data.customer])).rows.length,'Customer not found.');
    const result = await client.query(`INSERT INTO orders(order_id,customer_id,service,pickup_label,drop_label,
      schedule_date,total_gross_weight,total_units,final_payable,pickup_note,booking_source)
      VALUES('MO-' || upper(substr(gen_random_uuid()::text,1,8)),$1,$2,$3,$4,$5,$6,$7,$8,$9,'Manual') RETURNING *`,
      [data.customer,data.service,data.pickup,data.destination,data.date,data.weight,data.units,data.amount,data.note]);
    const row = result.rows[0];
    await event(client,row,req.user,'Manual booking');
    return row;
  });
}));

router.patch('/:id', endpoint(async req => {
  const admin = req.user.role === 'admin';
  check(admin || driverRoles.includes(req.user.role),'Access denied.',403);
  const {stage, driver, note, previous} = parse(Joi.object({
    stage:text,previous:text,driver:Joi.string().uuid(),note:Joi.string().trim().max(500).allow(''),
  }).required(),req.body);
  return change(req.user,stage,'orders',async client => {
    const row = (await client.query('SELECT * FROM orders WHERE order_id=$1 FOR UPDATE',[req.params.id])).rows[0];
    check(row && (admin || row.driver_ref === req.user.id),'Order not found.',404);
    check(row.stage === previous && steps[row.stage]?.includes(stage),'Order changed. Refresh to see the latest status.',409);
    check(admin || !['Assigned','Booked','Cancelled'].includes(stage),'Admin only.',403);
    check(stage !== 'Cancelled' || row.booking_source === 'Manual','Wallet bookings require the refund workflow.');
    check(!['Exception','Returned','Cancelled'].includes(stage) || note,'Please include the reason.');
    let assigned = row.driver_ref;
    if (stage === 'Assigned') {
      check(driver && (await client.query("SELECT 1 FROM drivers WHERE id=$1 AND status='Approved'",[driver])).rows.length,
        'Choose an approved driver.');
      assigned = driver;
    }
    if (stage === 'Booked' || stage === 'Cancelled') assigned = null;
    const result = await client.query(`UPDATE orders SET stage=$1,driver_ref=$2,
      delivered_at=CASE WHEN $1='Delivered' THEN now() ELSE NULL END WHERE order_id=$3 RETURNING *`,
      [stage,assigned,row.order_id]);
    if (stage === 'Delivered') await client.query('UPDATE drivers SET total_deliveries=total_deliveries+1 WHERE id=$1',[assigned]);
    await event(client,result.rows[0],req.user,note);
    return result.rows[0];
  });
}));
module.exports = router;
