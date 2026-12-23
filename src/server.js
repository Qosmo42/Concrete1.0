const http = require('node:http');
const { route } = require('./router');
const { sendError } = require('./utils');

const server = http.createServer((req, res) => {
  const started = Date.now();
  const timestamp = new Date().toISOString();
  res.on('finish', () => {
    console.log(`[${timestamp}] ${req.method} ${req.url} ${res.statusCode} - ${Date.now() - started}ms`);
  });
  Promise.resolve(route(req, res)).catch(error => {
    if (res.headersSent) return res.end();
    if (error.status === 400 || error.status === 413) return sendError(res, error.status, error.message);
    console.error(error);
    sendError(res, 500, 'Internal server error');
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Server listening on port ${port}`));
