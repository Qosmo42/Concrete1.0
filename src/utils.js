export function sendJson(res, status, data, headers = {}) {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        ...headers,
    });

    if (status === 204) {
        res.end();
        return;
    }

    res.end(JSON.stringify(data));
}

export function sendError(res, status, message, details) {
    const error = { status, message };
    if (details && details.length > 0) {
        error.details = details;
    }
    sendJson(res, status, { error });
}

export async function readBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(chunk);
    }

    const raw = Buffer.concat(chunks).toString('utf-8').trim();
    if (!raw) {
        const err = new Error('Body is empty');
        err.statusCode = 400;
        throw err;
    }

    let parsed;
    try {
        parsed = JSON.parse(raw);
    } catch {
        const err = new Error('Invalid JSON');
        err.statusCode = 400;
        throw err;
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        const err = new Error('Body must be a JSON object');
        err.statusCode = 400;
        throw err;
    }

    return parsed;
}