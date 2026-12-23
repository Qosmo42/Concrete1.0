import http from 'node:http';
const ALLOWED = new Set(['cdn.santiauth.com', 'api.santiauth.com', 'raw.githubusercontent.com']);
const DROP_REQ = new Set(['host','connection','content-length','accept-encoding','x-forwarded-for','x-forwarded-proto','x-forwarded-port','x-request-start','x-render-origin-server','cf-connecting-ip','cf-ray','cf-ipcountry','cf-visitor','cdn-loop','true-client-ip','rndr-id','render-proxy-ttl']);
const DROP_RES = new Set(['content-encoding','transfer-encoding','connection','content-length']);

http.createServer(async (req, res) => {
  try {
    const raw = req.url.slice(1).replace(/^(https?):\/+/, '$1://');
    const target = new URL(raw);
    if (!ALLOWED.has(target.hostname)) return res.writeHead(403).end();
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) if (!DROP_REQ.has(k)) headers[k] = v;
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const r = await fetch(target, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined });
    const out = {};
    r.headers.forEach((v, k) => { if (!DROP_RES.has(k)) out[k] = v; });
    res.writeHead(r.status, out);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.writeHead(502).end(String(e));
  }
}).listen(process.env.PORT || 8080);
