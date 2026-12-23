'use strict';
/* Netlify Function entry: all /api/* routes reuse the exact same handler
   as server.js (Arabic UI/features/live refresh unchanged).
   Static UI is published from public/ by Netlify. */
const handler = require('../../server.js');

exports.handler = async (event) => {
  // event.path is the original /api/... path on a 200 rewrite; normalize
  // defensively in case the function path itself is passed through.
  let p = event.path || '/api/health';
  const marker = '/.netlify/functions/api';
  if (p.startsWith(marker)) p = '/api' + p.slice(marker.length);
  if (!p.startsWith('/api')) p = '/api' + (p.startsWith('/') ? p : '/' + p);
  const qs = event.rawQuery ? '?' + event.rawQuery
    : (event.queryStringParameters && Object.keys(event.queryStringParameters).length
      ? '?' + new URLSearchParams(event.queryStringParameters).toString() : '');

  return new Promise((resolve) => {
    const req = { url: p + qs, method: event.httpMethod || 'GET', headers: event.headers || {} };
    const res = {
      statusCode: 200,
      headers: {},
      writeHead(code, headers) { this.statusCode = code; Object.assign(this.headers, headers || {}); return this; },
      setHeader(k, v) { this.headers[k] = v; },
      end(body) {
        resolve({
          statusCode: this.statusCode,
          headers: this.headers,
          body: body == null ? '' : (Buffer.isBuffer(body) ? body.toString('utf8') : String(body)),
        });
      },
    };
    Promise.resolve(handler(req, res)).catch((e) => {
      resolve({ statusCode: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ error: 'المصدر غير متاح مؤقتًا، حاول تاني', detail: String(e && e.message || e) }) });
    });
  });
};
