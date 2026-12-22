import {
    handleCreate,
    handleDelete,
    handleGetOne,
    handleInfo,
    handleList,
    handlePatch,
    handleReplace,
} from './handlers.js';
import { sendError } from './utils.js';

export async function route(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathName = url.pathname;
    const method = req.method;

    if (pathName === '/') {
        if (method === 'GET') return handleInfo(req, res);
        res.setHeader('Allow', 'GET');
        return sendError(res, 405, 'Method not allowed');
    }

    if (pathName === '/api/courses') {
        if (method === 'GET') return handleList(req, res, url);
        if (method === 'POST') return handleCreate(req, res);
        res.setHeader('Allow', 'GET, POST');
        return sendError(res, 405, 'Method not allowed');
    }

    const match = pathName.match(/^\/api\/courses\/([^/]+)$/);
    if (match) {
        const id = match[1];
        if (method === 'GET') return handleGetOne(req, res, id);
        if (method === 'PUT') return handleReplace(req, res, id);
        if (method === 'PATCH') return handlePatch(req, res, id);
        if (method === 'DELETE') return handleDelete(req, res, id);
        res.setHeader('Allow', 'GET, PUT, PATCH, DELETE');
        return sendError(res, 405, 'Method not allowed');
    }

    return sendError(res, 404, 'Not found');
}