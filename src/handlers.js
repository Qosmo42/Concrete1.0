const { randomUUID } = require('node:crypto');
const { resource, base, filterField, student } = require('./config');
const { readAll, change } = require('./storage');
const { validate } = require('./validate');
const { parseBody, sendJson, sendError } = require('./utils');

function info(res) {
  sendJson(res, 200, {
    name: student.name,
    group: student.group,
    variant: student.variant,
    resource,
    endpoints: ['GET /', `GET ${base}`, `GET ${base}/:id`, `POST ${base}`, `PUT ${base}/:id`, `PATCH ${base}/:id`, `DELETE ${base}/:id`],
  });
}

async function list(req, res, url) {
  let records = await readAll();
  if (url.searchParams.has(filterField)) {
    const value = url.searchParams.get(filterField).toLowerCase();
    records = records.filter(record => String(record[filterField] ?? '').toLowerCase() === value);
  }
  sendJson(res, 200, { count: records.length, data: records });
}

async function get(req, res, id) {
  const record = (await readAll()).find(item => item.id === id);
  if (!record) return sendError(res, 404, 'Record not found');
  sendJson(res, 200, { data: record });
}

async function create(req, res) {
  const body = await parseBody(req);
  const { data, errors } = validate(body, false);
  if (errors.length) return sendError(res, 400, 'Validation failed', errors);
  const now = new Date().toISOString();
  const record = { id: randomUUID(), ...data, createdAt: now, updatedAt: now };
  await change(records => { records.push(record); return { save: true }; });
  sendJson(res, 201, { data: record }, { Location: `${base}/${record.id}` });
}

async function update(req, res, id, partial) {
  const result = await change(async records => {
    const index = records.findIndex(item => item.id === id);
    if (index < 0) return { save: false, status: 404 };
    const body = await parseBody(req);
    const { data, errors } = validate(body, partial);
    if (errors.length) return { save: false, status: 400, errors };
    const old = records[index];
    const record = partial
      ? { ...old, ...data, updatedAt: new Date().toISOString() }
      : { id: old.id, ...data, createdAt: old.createdAt, updatedAt: new Date().toISOString() };
    records[index] = record;
    return { save: true, record };
  });
  if (result.status === 404) return sendError(res, 404, 'Record not found');
  if (result.status === 400) return sendError(res, 400, 'Validation failed', result.errors);
  sendJson(res, 200, { data: result.record });
}

async function remove(req, res, id) {
  const result = await change(records => {
    const index = records.findIndex(item => item.id === id);
    if (index < 0) return { save: false, status: 404 };
    records.splice(index, 1);
    return { save: true };
  });
  if (result.status === 404) return sendError(res, 404, 'Record not found');
  sendJson(res, 204);
}

module.exports = { info, list, get, create, update, remove };
