const pool = require('../../config/db');
const Joi = require('joi');

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { httpStatus: status });
}
function parse(schema, data) {
  const { value, error } = schema.validate(data);
  check(!error, error?.details[0].message);
  return value;
}
function endpoint(handler) {
  return async (req, res) => {
    try {
      const data = await handler(req, res);
      if (!res.headersSent) res.json({ success: true, data });
    } catch (e) {
      if (res.headersSent) return;
      const conflict = e.code === '23505';
      const status = e.httpStatus || (conflict ? 409 : 500);
      if (status === 500) console.error('Workspace request failed', req.method, req.path, e.code);
      const message = conflict ? 'A record with this reference already exists.' :
        e.httpStatus ? e.message : 'Unable to complete this request. Please retry.';
      res.status(status).json({ success: false, message });
    }
  };
}
function actor(user) {
  return user.role + ':' + user.id;
}
async function change(user, action, resource, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const row = await operation(client);
    check(row, 'This record changed. Refresh and try again.', 409);
    await client.query('INSERT INTO activity_log(actor,action,resource,reference) VALUES($1,$2,$3,$4)',
      [actor(user), action, resource, row.order_id || row.id]);
    await client.query('COMMIT');
    return row;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
module.exports = { pool, check, parse, endpoint, actor, change, Joi };
