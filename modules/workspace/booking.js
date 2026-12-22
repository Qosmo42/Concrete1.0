const router = require('express').Router();
const { pool, parse, check, endpoint, Joi } = require('./common');
const { services } = require('./catalog');
const Orders = require('../../models/OrderManager/order-manager-register');

async function discount(code, subtotal) {
  if (!code) return 0;
  const result = await pool.query(`SELECT fields FROM work_records WHERE kind='coupons'
    AND NOT archived AND status='Active' AND upper(fields->>'Code')=upper($1)
    AND (fields->>'Expiry')::date >= CURRENT_DATE LIMIT 1`,[code.trim()]);
  const coupon = result.rows[0]?.fields;
  check(coupon,'This discount code is invalid or expired.');
  check(subtotal >= coupon['Minimum spend'],'Minimum spend is ₹'+coupon['Minimum spend']+'.');
  return Math.round(subtotal * coupon['Discount percent']) / 100;
}

router.get('/',endpoint(async ({user})=>{
  check(user.role==='customer','Customer only.',403);
  const rates = await pool.query(`SELECT fields->>'Service' AS service FROM work_records
    WHERE kind='rates' AND status='Active' AND NOT archived`);
  const customer = await pool.query('SELECT wallet_balance FROM customers WHERE customer_id=$1',[user.id]);
  return {services: Object.fromEntries(rates.rows.map(r=>[r.service,services[r.service]])),balance:customer.rows[0].wallet_balance};
}));
router.post('/coupon',endpoint(async req=>{
  const {code,subtotal}=parse(Joi.object({code:Joi.string().trim().max(200).required(),subtotal:Joi.number().min(0).max(1e10).required()}).required(),req.body);
  return {discount:await discount(code,subtotal)};
}));

const field=Joi.string().trim().max(250).required();
const details=Joi.object({
  service:Joi.string().valid(...Object.keys(services)).required(),pickup:field,destination:field,
  date:Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  units:Joi.number().integer().positive().max(1e6).required(), weight:Joi.number().positive().max(1e7).required(),
  commodity:field,code:Joi.string().trim().max(200).allow(''),note:Joi.string().max(500).allow(''),
});
async function quote(data){
  check(Number.isFinite(Date.parse(data.date)) && new Date(data.date).toISOString().startsWith(data.date) &&
    data.date>=new Date(Date.now()+19800000).toISOString().slice(0,10),'Select today or a future pickup date.');
  const result=await pool.query(`SELECT fields FROM work_records WHERE kind='rates' AND NOT archived
    AND status='Active' AND fields->>'Service'=$1`,[data.service]);
  const rate=result.rows[0]?.fields;
  check(rate,'This service does not have an active rate.');
  const subtotal=Number(Math.max(rate.Minimum,rate['Base fare']+data.weight*rate['Per kg']).toFixed(2));
  const deduction=await discount(data.code,subtotal);
  return {subtotal,discount:deduction,total:Math.round(subtotal-deduction)};
}
router.post('/quote',endpoint(req=>quote(parse(details.required(),req.body))));
router.post('/',endpoint(async req=>{
  check(req.user.role==='customer','Customer only.',403);
  const data=parse(details.keys({total:Joi.number().integer().min(0).required()}).required(),req.body);
  const price=await quote(data);
  check(price.total===data.total,'Price changed. Review a new quote.',409);
  try{
    return await Orders.createOrder({
      customer_id:req.user.id, service:data.service, pickup_label:data.pickup,drop_label:data.destination,
      schedule_date:data.date, pickup_note:data.note,commodity:[data.commodity], price_module_type:'service',
      total_units:data.units, total_gross_weight:data.weight, chargeable_weight:data.weight,
      transportation_charges:price.subtotal,applied_coupon:data.code||null,coupon_discount:price.discount,
      pre_tax_amount:price.subtotal-price.discount,final_payable:price.total,
    });
  }catch(e){
    if (e.message.startsWith('Insufficient')) check(false,e.message);
    throw e;
  }
}));
module.exports={router,discount};
