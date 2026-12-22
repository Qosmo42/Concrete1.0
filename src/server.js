import http from 'node:http';
import { route } from './router.js';
import { sendError } from './utils.js';

const PORT = Number(process.env.PORT) || 3000;

const server = http.createServer((req, res) => {
    const start = Date.now();

    res.on('finish', () => {
        const time = Date.now() - start;
        console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} ${res.statusCode} ${time}ms`);
    });

    route(req, res).catch((err) => {
        if (err.statusCode && err.statusCode < 500) {
            sendError(res, err.statusCode, err.message);
            return;
        }
        console.error(err);
        if (!res.headersSent) {
            sendError(res, 500, 'Internal server error');
        }
    });
});

server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});