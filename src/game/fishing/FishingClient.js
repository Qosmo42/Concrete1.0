import { CATALOG_BY_ID } from './FishCatalog.js';
import { CLUB_ID, drawCast, fishingDay, offer, quota, quote, stocking } from './Fishery.js';

// 免登录开发试玩独立计算，同一份规则，绝不在联网失败后改为本地发钱。
export function createFishingClient(auth, store) {
  const session = () => auth?.isLoggedIn?.() && !(store.isUnlockAllMode?.() && !store.isInfiniteCoins?.()) ? auth.getToken() : '';
  let owner = null, report = null, refreshed = 0, pendingState = null, seq = 0;
  let buying = false, unconfirmed = null;
  function resetSession() {
    const token = session();
    if (owner !== token) {
      owner = token;
      unconfirmed = null;
      report = null;
      refreshed = 0;
      pendingState = null;
      seq++;
    }
    return token;
  }
  function practice() {
    const day = fishingDay(Date.now());
    const data = store?.getFishingState?.()?.practice;
    return data?.day === day ? data : { day, quota: quota(), mine: null, stock: stocking(day), pending: data?.pending ? { ...data.pending, offer: 0 } : null };
  }
  function localReport(data = practice()) {
    const { day, stock, quota, mine } = data;
    return { day, stock, quota, mine, pending: !!data.pending, top: [], occupied: [], practice: true, serverTime: Date.now(),
      reset: Date.parse(day + 'T00:00:00+08:00') + 86400000 };
  }
  function saveLocal(data) {
    store.saveFishingPractice(data);
    report = localReport(data);
  }
  async function request(op, data, token) {
    const id = ++seq;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const root = (auth.getApiBase?.() || '').replace(/\/$/, '');
      const response = await fetch(root + '/api/fishing/' + op, {
        method: data ? 'POST' : 'GET', signal: controller.signal, cache: 'no-store',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: data && JSON.stringify(data),
      });
      const res = await response.json();
      if (token !== session()) return { ok: false, error: '已切换账号' };
      if (res.report && (id === seq || op !== 'state')) {
        report = res.report;
        refreshed = Date.now();
      }
      if (res.collection || (res.ok && (res.landing || res.purchase))) store.applyFishingReceipt(res);
      return res;
    } catch {
      return { ok: false, retry: true, error: '网络暂时中断，请重试' };
    } finally {
      clearTimeout(timeout);
    }
  }
  async function submit(op, body, token) {
    if (session() !== token || !token) return { ok: false, error: '本次会话已结束' };
    const flushed = await store.flushPendingCloudSave();
    if (!flushed?.ok || token !== session()) return { ok: false, retry: true, error: '云端存档还未同步，请重试' };
    return request(op, body, token);
  }
  function read() {
    if (!resetSession() && (!report || report.day !== fishingDay(Date.now()))) report = localReport();
    return report;
  }
  function refresh(force = false) {
    const token = resetSession();
    if (!token) return Promise.resolve(read());
    if (pendingState) return pendingState;
    if (!force && report && Date.now() - refreshed < 8000) return Promise.resolve(report);
    const query = request('state', undefined, token)
      .then(() => read())
      .finally(() => { if (pendingState === query) pendingState = null; });
    pendingState = query;
    return query;
  }
  async function buy(sku) {
    const token = resetSession();
    if (!token) return store.buyPracticeTackle(sku, practice().stock);
    if (buying) return { ok: false, error: '上一笔订单正在确认' };
    buying = true;
    try {
      // 断网重试沿用原订单号。即使上次已经扣款、回执丢失，也只购买一次。
      if (unconfirmed?.sku !== sku) {
        const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), x => x.toString(16).padStart(8, '0')).join('');
        unconfirmed = { id, sku };
      }
      const order = unconfirmed;
      const res = await submit('buy', order, token);
      if (!res.retry && unconfirmed === order) unconfirmed = null;
      return res;
    } finally {
      buying = false;
    }
  }
  async function begin(options) {
    const token = resetSession();
    if (token) {
      const { spotId, bayNo, rodLevel } = options;
      const res = await submit('cast', { spotId, bayNo, rodLevel }, token);
      if (res.cast) res.cast.session = token;
      return res;
    }
    const data = practice();
    if (data.pending) return { ok: true, landing: data.pending, report: localReport(data) };
    const cast = drawCast({ ...options, day: data.day, stock: data.stock });
    if (!cast) return { ok: false, error: '本日放鱼已钓完，请到免费钓台' };
    return { ok: true, cast: { ...cast, session: '', id: 'local:' + Date.now() + ':' + cast.seed } };
  }
  async function land(cast, fight, moves) {
    if (cast.session !== session()) return { ok: false, error: '已切换账号' };
    if (cast.session) return submit('land', { id: cast.id, proof: { hookMs: fight.hookMs, moves } }, cast.session);
    const data = practice();
    if (data.pending?.id === cast.id) return { ok: true, landing: data.pending, report: localReport(data) };
    const item = CATALOG_BY_ID.get(cast.fishId);
    if (cast.spotId === CLUB_ID) {
      if (!store.consumeFishingCast().ok) return { ok: false, error: '钓次已用完' };
      if (data.day === cast.day) data.stock.find(r => r.id === item.id).left -= cast.units;
    }
    if (cast.baitId) store.consumeFishingBait?.(cast.baitId);
    const saved = store.recordFishingCatch({ id: item.id, weightKg: cast.weightKg });
    const price = quote(cast, fight.score);
    data.pending = { id: cast.id, fishId: item.id, day: cast.day, spotId: cast.spotId, weightKg: cast.weightKg, price,
      offer: data.day === cast.day ? offer(price, data.quota) : 0, score: fight.score, action: '', paid: 0 };
    if (data.day === cast.day && item.rarity !== 'curio' && cast.units > (data.mine?.units || 0)) {
      data.mine = { nick: '我的纪录', fish: item.id, units: cast.units, spot: cast.spotId, skill: fight.score, mine: 1 };
    }
    saveLocal(data);
    return { ...saved, landing: data.pending, report };
  }
  async function choose(landing, action) {
    const token = resetSession();
    if (token) return submit('choose', { id: landing.id, action }, token);
    const data = practice();
    if (!data.pending || data.pending.id !== landing.id) return { ok: false, error: '渔获已处理或已过期' };
    let paid = 0, inAquarium = false;
    if (action === 'keep') {
      const res = store.addAquariumFish({ catchId: landing.id, id: landing.fishId, weightKg: landing.weightKg });
      if (!res.ok) return res;
      inAquarium = res.inAquarium;
    } else if (action === 'sell') {
      paid = offer(data.pending.price, data.quota);
      if (!paid || landing.day !== data.day) return { ok: false, error: '今日回收已达上限' };
      data.quota = quota(data.quota.sales + 1, data.quota.coins + paid);
      store.addCoins(paid, 'fishing');
    }
    data.pending = null;
    saveLocal(data);
    return { ok: true, inAquarium, report, landing: { ...landing, action, paid, offer: 0 } };
  }
  async function move(id, destination, swapId) {
    const token = resetSession();
    if (token) return submit('move', { id, destination, swapId }, token);
    return store.moveAquariumFish(id, destination, swapId);
  }
  function cancel(cast, staySeated = false) {
    if (cast?.session && cast.session === session()) void request('cancel', { id: cast.id, staySeated }, cast.session);
  }
  return { read, refresh, buy, begin, land, choose, move, cancel };
}
