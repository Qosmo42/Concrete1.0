const router = require('express').Router();
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { pool, parse, endpoint, check, change, Joi } = require('./common');
const { authMiddleware } = require('../../utils/authMiddleware');

const tables = {customer:'customers',vendor:'vendors',driver:'drivers',employee:'employees'};
const digest = token => crypto.createHash('sha256').update(token).digest('hex');
const generic = 'If the account exists, your request is queued for administrator review.';

router.use((req,res,next)=>{res.set('Cache-Control','no-store');next()});
router.post('/request',endpoint(async req => {
  const {type,email}=parse(Joi.object({
    type:Joi.string().valid(...Object.keys(tables)).required(),email:Joi.string().email().max(254).required()
  }).required(), req.body);
  // Requests never issue credentials. A human must verify the account holder first.
  await pool.query(`INSERT INTO recovery_requests(account_type,account_id,email)
    SELECT $1,id,email FROM ${tables[type]} WHERE email=$2
    ON CONFLICT(account_type,account_id) DO UPDATE SET requested_at=now(),state='Pending',digest=NULL
    WHERE recovery_requests.state='Used' OR recovery_requests.requested_at < now()-interval '1 day'`,[type,email]);
  return generic;
}));
router.post('/complete',endpoint(async req=>{
  const {code,password}=parse(Joi.object({
    code:Joi.string().trim().max(100).required(),password:Joi.string().min(8).max(72).required(),
  }).required(),req.body);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const row=(await client.query(`UPDATE recovery_requests SET state='Used',digest=NULL
      WHERE digest=$1 AND state='Issued' AND expires_at>now() RETURNING *`,[digest(code)])).rows[0];
    check(row,'Invalid or expired code.');
    const result=await client.query(`UPDATE ${tables[row.account_type]} SET password=$1
      WHERE id=$2 AND email=$3 RETURNING id`,[await bcrypt.hash(password,10),row.account_id,row.email]);
    check(result.rows.length,'Account changed. Request a new code.');
    await client.query('COMMIT');
    return 'Password changed. You can sign in now.';
  }catch(err){await client.query('ROLLBACK');throw err;}
  finally{client.release();}
}));
router.use(authMiddleware(['admin']));
router.get('/',endpoint(async()=> (await pool.query(`SELECT id,account_type,email,requested_at,state,expires_at
  FROM recovery_requests WHERE state!='Used' ORDER BY requested_at DESC`)).rows));
router.post('/:id/issue',endpoint(async req=>{
  const id=parse(Joi.string().uuid(),req.params.id);
  check(req.body.verified===true,'Verify the account holder before issuing a code.');
  const code=crypto.randomBytes(24).toString('base64url');
  await change(req.user,'Issued recovery code','recovery',async client=>(await client.query(
    `UPDATE recovery_requests SET state='Issued',digest=$1,expires_at=now()+interval '15 minutes'
    WHERE id=$2 AND state!='Used' AND account_id<>$3 RETURNING id`,[digest(code),id,req.user.id])).rows[0]);
  return code;
}));
module.exports=router;
