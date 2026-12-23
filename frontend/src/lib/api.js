// Thin fetch wrapper. All AI calls go through our Flask backend; the browser never
// talks to OpenRouter and never sees the API key.

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function request(method, url, body, { isForm = false } = {}) {
  const headers = { 'X-SVT-Request': '1' }
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  let res
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('Serveur injoignable. Vérifiez votre connexion.', 0)
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && data.session_expired) {
    // The server ended the session (inactivity, revoked device): tell the app once.
    window.dispatchEvent(new CustomEvent('svt:session-expired'))
  }
  if (res.status === 503 && data.maintenance) {
    window.dispatchEvent(new CustomEvent('svt:maintenance', { detail: { message: data.error } }))
  }
  if (!res.ok) throw new ApiError(data.error || `Erreur ${res.status}`, res.status)
  // Ilmova Points: the server says how many points an action earned (lesson, quiz, exercise, video).
  if (method !== 'GET' && typeof data.points === 'number' && data.points > 0) {
    window.dispatchEvent(new CustomEvent('svt:points', { detail: { points: data.points } }))
  }
  return data
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body ?? {}),
  patch: (url, body) => request('PATCH', url, body),
  put: (url, body) => request('PUT', url, body),
  del: (url, body) => request('DELETE', url, body),
  upload: (url, formData) => request('POST', url, formData, { isForm: true }),
}

/**
 * POST to an SSE endpoint and call onEvent for each `data:` JSON payload.
 * We use fetch + ReadableStream instead of EventSource because EventSource cannot POST.
 */
export async function streamChat(payload, onEvent, signal) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-SVT-Request': '1' },
    body: JSON.stringify(payload),
    signal,
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new ApiError(data.error || `Erreur ${res.status}`, res.status)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      if (block.startsWith('data: ')) {
        try {
          onEvent(JSON.parse(block.slice(6)))
        } catch {
          /* ignore malformed block */
        }
      }
    }
  }
}
