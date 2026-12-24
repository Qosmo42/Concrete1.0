import { handleRequest } from '../server.mjs'

export default async function handler(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const original =
    req.headers['x-forwarded-uri'] ||
    req.headers['x-invoke-path'] ||
    req.headers['x-vercel-original-path'] ||
    ''
  if (typeof original === 'string' && original.startsWith('/') && !original.startsWith('/api')) {
    req.url = original
  } else if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    const stripped = url.pathname === '/api' ? '/' : url.pathname.slice('/api'.length) || '/'
    req.url = `${stripped}${url.search}`
  }
  if ((req.method === 'POST' || req.method === 'post') && (req.url === '/' || req.url === '/api')) {
    req.url = '/unlock'
  }
  await handleRequest(req, res)
}
