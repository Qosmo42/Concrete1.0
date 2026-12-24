const FLUSH_MS = 15_000;
const HEARTBEAT_MS = 30_000;
const MAX_QUEUE = 100;
const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 32;

// 到访和门店交互都要求处在同一高度范围，避免把高架、缆车乘客计入街边门店。
export function atMerchantLevel(playerPos, worldY) {
  return !Number.isFinite(playerPos.y) || !Number.isFinite(worldY) || Math.abs(playerPos.y - worldY) <= 6;
}

function newId() {
  if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('');
}

const clean = (value, limit = 80) =>
  String(value || '')
    .trim()
    .slice(0, limit);

// 相同访问的各段共用 visitId。重试只复用相同 eventId，避免已入库但响应丢失时重复累加。
export function createO2OAnalytics({
  authClient,
  baseUrl = '',
  now = () => performance.now(),
  send = (...args) => globalThis.fetch(...args),
} = {}) {
  const url = `${baseUrl}/api/o2o/analytics`;
  const token = () => authClient?.getToken?.() || '';
  const createSession = () => ({ token: token(), queue: [], visits: new Map(), lastFlush: now() });
  let session = createSession();
  let disposed = false;

  function enqueue(ev) {
    const eventType = clean(ev?.eventType || ev?.type, 40);
    const targetId = clean(ev?.targetId || ev?.id || ev?.couponId || ev?.merchantId);
    if (!eventType || !targetId) return;
    const event = {
      eventType,
      eventId: newId(),
      targetId,
      merchantId: clean(ev.merchantId),
      couponId: clean(ev.couponId),
      visitId: clean(ev.visitId),
      district: clean(ev.district, 48),
      dwellMs: Math.max(0, Math.round(Number(ev.dwellMs) || 0)),
    };
    if (session.queue.length >= MAX_QUEUE) session.queue.shift();
    session.queue.push({ event, attempts: 0 });
  }

  async function sendBatch(owner, batch, useBeacon) {
    const body = JSON.stringify({ events: batch.map((item) => item.event) });
    // Beacon 不能带登录凭据。登录用户始终以入队时的会话发送，禁止将凭据拼入 URL。
    if (useBeacon && !owner.token && globalThis.navigator?.sendBeacon) {
      try {
        if (navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }))) return batch.length;
      } catch {
        // 页面退出时仍可尝试 keepalive。
      }
    }
    const headers = { 'Content-Type': 'application/json' };
    if (owner.token) headers.Authorization = `Bearer ${owner.token}`;
    try {
      const response = await send(url, {
        method: 'POST',
        headers,
        body,
        keepalive: true,
        signal: globalThis.AbortSignal?.timeout?.(10_000),
      });
      if (response.ok && (await response.json())?.ok) return batch.length;
      if ([400, 401, 403, 413].includes(response.status)) return 0;
    } catch {
      // 下次定时发送重试。退出或切换账户后不把旧事件写到新会话。
    }
    if (!disposed && owner === session) {
      const retry = batch.filter((item) => ++item.attempts < MAX_ATTEMPTS);
      owner.queue.unshift(...retry.slice(0, MAX_QUEUE - owner.queue.length));
    }
    return 0;
  }

  async function flush(owner, useBeacon = false) {
    owner.lastFlush = now();
    const pending = owner.queue.splice(0);
    const batches = [];
    for (let i = 0; i < pending.length; i += BATCH_SIZE) {
      batches.push(sendBatch(owner, pending.slice(i, i + BATCH_SIZE), useBeacon));
    }
    return (await Promise.all(batches)).reduce((sum, count) => sum + count, 0);
  }

  function checkpoint(visit, at, entering = false) {
    const dwellMs = Math.max(0, Math.round(at - visit.start));
    if (entering || dwellMs > 0) {
      enqueue({ ...visit.event, dwellMs });
      visit.start = at;
    }
  }

  function endVisits(at) {
    if (!globalThis.document?.hidden) {
      for (const visit of session.visits.values()) checkpoint(visit, at);
    }
    session.visits.clear();
  }

  function syncOwner() {
    if (disposed || session.token === token()) return;
    endVisits(now());
    void flush(session, true);
    session = createSession();
  }
  const unsubscribe = authClient?.onAuthChange?.(syncOwner);

  function trackEvent(ev) {
    if (disposed) return;
    syncOwner();
    enqueue(ev);
  }

  function flushAnalytics({ useBeacon = false, includeOpen = false } = {}) {
    if (disposed) return Promise.resolve(0);
    syncOwner();
    if (includeOpen && !globalThis.document?.hidden) {
      const at = now();
      for (const visit of session.visits.values()) checkpoint(visit, at);
    }
    return flush(session, useBeacon);
  }

  // 用可见页面的单调时钟计时，避免低帧率下引擎截断 dt 导致少报停留时间。
  function update(merchants, playerPos) {
    if (disposed || globalThis.document?.hidden) return;
    syncOwner();
    const at = now();
    const visits = session.visits;
    if (!playerPos) {
      endVisits(at);
    } else {
      for (const m of merchants.values()) {
        if (!atMerchantLevel(playerPos, m.worldY)) continue;
        const dx = playerPos.x - m.x;
        const dz = playerPos.z - m.z;
        if (dx * dx + dz * dz > m.radius * m.radius) continue;
        let visit = visits.get(m.id);
        if (!visit) {
          visit = {
            event: {
              eventType: 'merchant_dwell',
              merchantId: m.id,
              targetId: m.id,
              district: m.district,
              visitId: newId(),
            },
            start: at,
          };
          visits.set(m.id, visit);
          checkpoint(visit, at, true);
        } else if (at - visit.start >= HEARTBEAT_MS) {
          checkpoint(visit, at);
        }
        visit.matched = true;
      }
      for (const [id, visit] of visits) {
        if (!visit.matched) {
          checkpoint(visit, at);
          visits.delete(id);
        } else {
          visit.matched = false;
        }
      }
    }
    if (at - session.lastFlush >= FLUSH_MS && session.queue.length) void flush(session);
  }

  function onVisibilityChange() {
    const at = now();
    if (document.hidden) {
      for (const visit of session.visits.values()) checkpoint(visit, at);
      void flush(session, true);
    } else {
      for (const visit of session.visits.values()) visit.start = at;
    }
  }

  function onPageHide() {
    endVisits(now());
    void flush(session, true);
  }

  globalThis.document?.addEventListener('visibilitychange', onVisibilityChange);
  globalThis.window?.addEventListener('pagehide', onPageHide);
  function dispose({ discard = false } = {}) {
    if (disposed) return;
    disposed = true;
    unsubscribe?.();
    globalThis.document?.removeEventListener('visibilitychange', onVisibilityChange);
    globalThis.window?.removeEventListener('pagehide', onPageHide);
    if (!discard) onPageHide();
  }

  return { trackEvent, flushAnalytics, update, dispose };
}
