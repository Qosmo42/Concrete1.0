const handlers = require('./handlers');
const { base } = require('./config');
const { sendError } = require('./utils');

async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  let allowed;
  let id;
  if (path === '/') allowed = ['GET'];
  else if (path === base) allowed = ['GET', 'POST'];
  else if (path.startsWith(`${base}/`) && path.length > base.length + 1 && !path.slice(base.length + 1).includes('/')) {
    allowed = ['GET', 'PUT', 'PATCH', 'DELETE'];
    try {
      id = decodeURIComponent(path.slice(base.length + 1));
    } catch {
      return sendError(res, 404, 'Route not found');
    }
  } else return sendError(res, 404, 'Route not found');

  if (!allowed.includes(req.method)) {
    return sendError(res, 405, 'Method not allowed', undefined, { Allow: allowed.join(', ') });
  }
  if (path === '/') return handlers.info(res);
  if (path === base) return req.method === 'GET' ? handlers.list(req, res, url) : handlers.create(req, res);
  if (req.method === 'GET') return handlers.get(req, res, id);
  if (req.method === 'PUT') return handlers.update(req, res, id, false);
  if (req.method === 'PATCH') return handlers.update(req, res, id, true);
  return handlers.remove(req, res, id);
}

module.exports = { route };
