import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const APP_BUILD = path.join(ROOT, 'app-build')
const PROTECTED_ICONS = path.join(ROOT, 'protected', 'icons')
const PUBLIC_DIR = path.join(ROOT, 'public')
const PORT = Number(process.env.PORT || 4174)
const HOST = process.env.HOST || '0.0.0.0'
const COOKIE = 'ski_mama_unlock'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365
const ATTEMPT_WINDOW_MS = 10 * 60 * 1000
const ATTEMPT_LIMIT = 8

const attempts = new Map()

const PUBLIC_FILES = new Set([
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-512-maskable.png',
  '/favicon.svg',
  '/sw.js',
])

const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
}

function appPassword() {
  return (process.env.SKI_MAMA_PASSWORD || '').trim()
}

function sessionKey() {
  const password = appPassword()
  if (!password) return null
  return crypto.createHmac('sha256', password).update('ski-mama-session-v1').digest()
}

function safeEqual(left, right) {
  const a = crypto.createHash('sha256').update(left).digest()
  const b = crypto.createHash('sha256').update(right).digest()
  return crypto.timingSafeEqual(a, b)
}

function signSession(expiresAt) {
  const key = sessionKey()
  if (!key) return null
  const payload = `v1.${expiresAt}`
  const mac = crypto.createHmac('sha256', key).update(payload).digest('hex')
  return `${payload}.${mac}`
}

function readCookie(header, name) {
  if (!header) return ''
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return ''
}

function isUnlocked(req) {
  const key = sessionKey()
  if (!key) return false
  const token = readCookie(req.headers.cookie, COOKIE)
  const parts = token.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1') return false
  const expiresAt = Number(parts[1])
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false
  const payload = `v1.${parts[1]}`
  const expected = crypto.createHmac('sha256', key).update(payload).digest('hex')
  const given = parts[2]
  if (given.length !== expected.length) return false
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

function cookieHeader(req, value, maxAge) {
  const proto = String(req.headers['x-forwarded-proto'] || '')
  const secure = proto.includes('https') ? '; Secure' : ''
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
  return forwarded.split(',')[0].trim() || req.socket.remoteAddress || 'unknown'
}

function tooManyAttempts(ip) {
  const now = Date.now()
  const current = attempts.get(ip)
  if (!current || now - current.start > ATTEMPT_WINDOW_MS) {
    attempts.set(ip, { start: now, count: 0 })
    return false
  }
  return current.count >= ATTEMPT_LIMIT
}

function recordAttempt(ip) {
  const now = Date.now()
  const current = attempts.get(ip)
  if (!current || now - current.start > ATTEMPT_WINDOW_MS) {
    attempts.set(ip, { start: now, count: 1 })
    return
  }
  current.count += 1
}

function sameOriginWrite(req) {
  const site = req.headers['sec-fetch-site']
  if (site === 'same-origin' || site === 'none') return true
  if (site) return false
  const origin = req.headers.origin
  return Boolean(origin) && origin !== 'null'
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    ...headers,
  })
  res.end(body)
}

function lockPage({ error = '', missingPassword = false } = {}) {
  const message = missingPassword
    ? 'The app password is not ready yet. Ask Mama to finish setup, then try again.'
    : error
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#FFF4E8" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Ski & Mama" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="icon" type="image/png" href="/icon-192.png" />
    <title>Ski & Mama</title>
    <style>
      :root { color-scheme: light; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100dvh;
        font-family: Nunito, Trebuchet MS, Segoe UI, sans-serif;
        color: #1f2a44;
        background:
          radial-gradient(circle at top left, #ffe8d2 0, transparent 32%),
          radial-gradient(circle at top right, #ffd6e8 0, transparent 28%),
          #fff6eb;
        padding: max(24px, env(safe-area-inset-top)) 20px max(24px, env(safe-area-inset-bottom));
        display: flex;
        align-items: center;
        justify-content: center;
      }
      main {
        width: min(100%, 420px);
        background: #fff;
        border-radius: 32px;
        padding: 28px 22px;
        box-shadow: 0 16px 40px rgba(31, 42, 68, 0.08);
        text-align: center;
      }
      img { width: 112px; height: 112px; border-radius: 28px; object-fit: cover; }
      h1 { margin: 16px 0 8px; font-size: 2rem; }
      p { margin: 0 0 18px; font-size: 1.1rem; font-weight: 700; color: #5b6785; }
      label { display: block; text-align: left; font-weight: 800; margin-bottom: 8px; }
      input {
        width: 100%;
        min-height: 56px;
        border: 2px solid #e7d3be;
        border-radius: 18px;
        padding: 0 16px;
        font: inherit;
        font-size: 1.2rem;
        font-weight: 800;
      }
      button {
        width: 100%;
        margin-top: 14px;
        min-height: 56px;
        border: 0;
        border-radius: 18px;
        background: #1f2a44;
        color: white;
        font: inherit;
        font-size: 1.2rem;
        font-weight: 900;
      }
      .error { color: #b42318; }
    </style>
  </head>
  <body>
    <main>
      <img src="/apple-touch-icon.png" alt="Ski" />
      <h1>Ski & Mama</h1>
      <p>Ask Mama to open our day.</p>
      ${message ? `<p class="error">${message}</p>` : ''}
      <form method="post" action="/unlock">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required />
        <button type="submit">Open</button>
      </form>
    </main>
  </body>
</html>`
}

function safeJoin(root, requestPath) {
  const decoded = decodeURIComponent(requestPath.split('?')[0])
  const resolved = path.normalize(path.join(root, decoded))
  if (!resolved.startsWith(root)) return null
  return resolved
}

function sendFile(res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' })
    return
  }
  const ext = path.extname(filePath)
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
  })
  fs.createReadStream(filePath).pipe(res)
}

function passwordFromBody(body) {
  if (body == null) return ''
  if (typeof body === 'string') return (new URLSearchParams(body).get('password') || '').trim()
  if (Buffer.isBuffer(body)) return (new URLSearchParams(body.toString('utf8')).get('password') || '').trim()
  if (typeof body === 'object' && typeof body.password === 'string') return body.password.trim()
  return ''
}

function readBody(req) {
  if (req.body != null) return Promise.resolve(req.body)
  if (req.readableEnded) return Promise.resolve('')
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 4096) {
        reject(new Error('too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function serveUnlocked(req, res, url) {
  if (url.pathname.startsWith('/icons/')) {
    const filePath = safeJoin(PROTECTED_ICONS, url.pathname.slice('/icons'.length))
    sendFile(res, filePath)
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    sendFile(res, safeJoin(APP_BUILD, url.pathname))
    return
  }

  if (PUBLIC_FILES.has(url.pathname)) {
    sendFile(res, safeJoin(PUBLIC_DIR, url.pathname))
    return
  }

  sendFile(res, path.join(APP_BUILD, 'index.html'))
}

export async function handleRequest(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

  if (req.method === 'GET' && PUBLIC_FILES.has(url.pathname)) {
    sendFile(res, safeJoin(PUBLIC_DIR, url.pathname))
    return
  }

  if (req.method === 'POST' && url.pathname === '/unlock') {
    if (!sameOriginWrite(req)) {
      send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' })
      return
    }
    const password = appPassword()
    if (!password) {
      send(res, 503, lockPage({ missingPassword: true }), { 'Content-Type': 'text/html; charset=utf-8' })
      return
    }
    const ip = clientIp(req)
    if (tooManyAttempts(ip)) {
      send(res, 429, lockPage({ error: 'Please wait a little, then try again.' }), {
        'Content-Type': 'text/html; charset=utf-8',
      })
      return
    }
    try {
      const body = await readBody(req)
      const submitted = passwordFromBody(body)
      if (!safeEqual(submitted, password)) {
        recordAttempt(ip)
        send(res, 401, lockPage({ error: 'That password did not match. Try again.' }), {
          'Content-Type': 'text/html; charset=utf-8',
        })
        return
      }
      const token = signSession(Date.now() + COOKIE_MAX_AGE * 1000)
      res.writeHead(303, {
        Location: '/',
        'Set-Cookie': cookieHeader(req, token || '', COOKIE_MAX_AGE),
        'Cache-Control': 'no-store',
      })
      res.end()
    } catch {
      send(res, 400, lockPage({ error: 'Please try again.' }), { 'Content-Type': 'text/html; charset=utf-8' })
    }
    return
  }

  if (req.method === 'POST' && url.pathname === '/lock') {
    if (!sameOriginWrite(req) || !isUnlocked(req)) {
      send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' })
      return
    }
    res.writeHead(303, {
      Location: '/',
      'Set-Cookie': cookieHeader(req, '', 0),
      'Cache-Control': 'no-store',
    })
    res.end()
    return
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain; charset=utf-8' })
    return
  }

  if (!isUnlocked(req)) {
    if (url.pathname.startsWith('/icons/') || url.pathname.startsWith('/assets/')) {
      send(res, 401, 'Locked', { 'Content-Type': 'text/plain; charset=utf-8' })
      return
    }
    send(res, 200, lockPage({ missingPassword: !appPassword() }), {
      'Content-Type': 'text/html; charset=utf-8',
    })
    return
  }

  serveUnlocked(req, res, url)
}

export default handleRequest

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isDirectRun) {
  const server = http.createServer((req, res) => {
    void handleRequest(req, res)
  })
  server.listen(PORT, HOST, () => {
    console.log(`Ski & Mama listening on http://127.0.0.1:${PORT}`)
  })
}
