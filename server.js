// Local-only teaching fixture. All transfers are fictional and kept in memory.
(async () => {
  const { createServer } = await import('node:http');
  const { readFile } = await import('node:fs/promises');
  const { dirname, join } = await import('node:path');
  const page = join(dirname(process.argv[1]), 'index.html');
  const references = new Set();
  const port = Number(process.env.PORT || 4173);

  createServer(async (req, res) => {
    const route = req.url.split('?')[0];
    const json = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    if (req.method === 'GET' && (route === '/' || route === '/index.html')) {
      try {
        const html = await readFile(page);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
      } catch {
        json(500, { error: 'Missing index.html' });
      }
      return;
    }
    if (req.method === 'POST' && route === '/api/reset') {
      references.clear();
      return json(200, { status: 'reset' });
    }
    if (req.method !== 'POST' || route !== '/api/transfers') {
      return json(404, { error: 'Not found' });
    }

    let input;
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192) return json(400, { error: 'Request too large' });
      }
      input = JSON.parse(body);
    } catch {
      return json(400, { error: 'Invalid JSON' });
    }

    const { recipient, amount, reference } = input ?? {};
    if (recipient !== 'Amina') return json(400, { error: 'Unknown recipient' });
    if (!Number.isInteger(amount) || amount < 1 || amount > 50000) {
      return json(400, { error: 'Amount must be an integer from 1 to 50000 XAF' });
    }
    if (typeof reference !== 'string' || !reference.trim()) {
      return json(400, { error: 'Reference required' });
    }
    const key = reference.trim();
    if (references.has(key)) return json(409, { error: 'Duplicate reference' });
    references.add(key);
    return json(201, { status: 'accepted', reference: key, amount, recipient });
  }).listen(port, '127.0.0.1', () => console.log('QA fixture at http://127.0.0.1:' + port));
})();
