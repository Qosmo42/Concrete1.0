const { pool, check, parse, endpoint, actor, change, Joi } = require('./common');
const { catalog, services } = require('./catalog');
const router = require('express').Router();
const types = {
  text: Joi.string().trim().max(200), note: Joi.string().trim().max(6000),
  email: Joi.string().trim().email(), url: Joi.string().uri({ scheme: ['http', 'https'] }).max(2048),
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).custom((v,h) =>
    Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v) ? v : h.error('any.invalid')),
  time: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/), month: Joi.string().pattern(/^\d{4}-(0[1-9]|1[0-2])$/),
  money: Joi.number().min(0).max(1e10).precision(2), count: Joi.number().integer().min(0).max(1e9),
  percent: Joi.number().min(0).max(100), hours: Joi.number().positive().max(24),
  rating: Joi.number().integer().min(1).max(5), number: Joi.number().positive().max(100000),
  latitude: Joi.number().min(-90).max(90), longitude: Joi.number().min(-180).max(180),
  service: Joi.string().valid(...Object.keys(services)),
};
function validateFields(spec, input) {
  const fields = {};
  for (const field of spec.fields) {
    const rule = types[field.type];
    fields[field.name] = field.required ? rule.required() : rule.empty('');
  }
  const data = parse(Joi.object(fields).required(), input);
  check(!data.End || !data.Start || data.End >= data.Start, 'End cannot be before start.');
  check(!data['Issue date'] || !data['Due date'] || data['Due date'] >= data['Issue date'], 'Due date cannot precede issue date.');
  check(!data.Deductions || data.Deductions <= data.Gross, 'Deductions exceed gross pay.');
  if (data.Registration) data.Registration = data.Registration.toUpperCase().replace(/\s/g, '');
  return data;
}

router.use('/:kind', (req,res,next) => {
  const spec = catalog[req.params.kind];
  const admin = req.user.role === 'admin';
  if (!spec || !(admin || spec.roles?.includes(req.user.role))) return res.sendStatus(403);
  req.spec = spec;
  req.admin = admin;
  req.owner = actor(req.user);
  next();
});

router.get('/:kind', endpoint(async req => {
  const spec = req.spec;
  const filter = req.admin || spec.shared ? null : req.owner;
  const publication = !req.admin && spec.readOnly ? (spec.kind === 'announcements' ? 'Published' : 'Approved') : null;
  const result = await pool.query(`SELECT * FROM work_records WHERE kind=$1 AND archived=$2
    AND ($3::text IS NULL OR owner_id=$3) AND ($4::text IS NULL OR status=$4)
    ORDER BY updated_at DESC,id DESC`,
    [spec.kind, req.query.archived === 'true' && req.admin, filter, publication]);
  return { spec, rows: result.rows, admin: req.admin, services };
}));

router.post('/:kind', endpoint(async req => {
  const { spec, admin, owner } = req;
  check(admin || !spec.readOnly, 'Only administrators may publish here.',403);
  const fields = validateFields(spec,req.body.fields);
  const status = req.body.status || spec.stages[0];
  check(spec.stages.includes(status), 'Invalid status.');
  if (!admin && spec.kind === 'tickets') {
    check(!fields.Reply && status === 'Open', 'Only support can respond.');
    if (fields.Order) check((await pool.query('SELECT 1 FROM orders WHERE customer_id=$1 AND order_id=$2',
      [req.user.id,fields.Order])).rows.length, 'Order not found.');
  }
  return change(req.user,'Created',spec.kind,async client => {
    const result = await client.query(`INSERT INTO work_records(kind,owner_id,fields,status)
      VALUES($1,$2,$3,$4) RETURNING *`,[spec.kind,owner,fields,status]);
    return result.rows[0];
  });
}));

router.put('/:kind/:id', endpoint(async req => {
  const { spec, admin, owner } = req;
  check(/^\d+$/.test(req.params.id),'Invalid record.');
  check(admin || (!spec.readOnly && !spec.appendOnly && spec.kind !== 'tickets'), 'Read only.',403);
  const { revision, status, archived } = req.body;
  check(Number.isInteger(revision) && spec.stages.includes(status), 'Invalid revision or status.');
  check(archived === undefined || (admin && typeof archived === 'boolean'), 'Only administrators can archive.',403);
  const fields = validateFields(spec,req.body.fields);
  return change(req.user, archived ? 'Archived' : 'Updated', spec.kind, async client => {
    const result = await client.query(`UPDATE work_records SET fields=$1,status=$2,
      archived=COALESCE($3,archived), revision=revision+1, updated_at=now()
      WHERE id=$4 AND kind=$5 AND revision=$6 AND ($7::boolean OR (owner_id=$8 AND NOT archived))
      RETURNING *`,[fields,status,archived,req.params.id,spec.kind,revision,admin,owner]);
    return result.rows[0];
  });
}));
module.exports = router;
