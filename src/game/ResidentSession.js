/**
 * One lifetime per login, including a new login by the same resident. Profile
 * patches (e.g. rename) keep the current lifetime. Never persist a bearer token.
 */
export function createResidentSession({ authClient, progressStore, onExpired, beforeLogout }) {
  let token = authClient.getToken();
  let generation = 0;
  let welcomed = false;
  let loggingOut = null;
  const timers = new Map();
  const waiters = new Set();

  function capture() {
    const owner = generation;
    return () => owner === generation && token === authClient.getToken();
  }

  function cancel(key) {
    if (!timers.has(key)) return;
    clearTimeout(timers.get(key));
    timers.delete(key);
  }

  function schedule(key, delayMs, run) {
    cancel(key);
    const current = capture();
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        if (current()) run();
      }, delayMs)
    );
  }

  function waitForWelcome(timeoutMs = 450) {
    if (welcomed) return Promise.resolve(true);
    return new Promise((resolve) => {
      const finish = (received) => {
        clearTimeout(timer);
        waiters.delete(finish);
        resolve(received);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      waiters.add(finish);
    });
  }

  function welcome() {
    welcomed = true;
    for (const finish of waiters) finish(true);
  }

  function invalidate() {
    generation++;
    for (const key of timers.keys()) cancel(key);
    for (const finish of waiters) finish(false);
    welcomed = false;
    loggingOut = null;
  }

  const unsubscribe = authClient.onAuthChange((_user, meta) => {
    const next = authClient.getToken();
    if (next === token) return;
    token = next;
    invalidate();
    if (!next && meta?.reason === 'expired') onExpired?.();
  });

  function applyLogin(result) {
    const user = authClient.getUser();
    if (!user?.id || user.id !== result?.user?.id || !authClient.isLoggedIn()) return false;
    if (result.user.residentNo && result.user.residentNo !== user.residentNo) return false;
    progressStore.hydrateFromServer(result.profile, user.residentNo || '', result.saveRevision);
    progressStore.setInfiniteCoins?.(Boolean(user.infiniteCoins));
    return true;
  }

  function logout(onSuccess, onSaveFailed) {
    if (loggingOut) return loggingOut;
    const current = capture();
    const attempt = Promise.resolve()
      .then(async () => {
        // 先用当前令牌提交最后一段停留。统计服务延迟不能阻塞玩家保存和退出。
        if (beforeLogout && current()) {
          let timer;
          try {
            await Promise.race([beforeLogout(), new Promise((resolve) => { timer = setTimeout(resolve, 1000); })]);
          } catch {
            // 领取和核销流水独立于遥测。
          } finally {
            clearTimeout(timer);
          }
        }
        if (!current()) return { ok: false, reason: 'session_changed' };
        return authClient.logout();
      })
      .then((result) => {
        if (result.ok && !authClient.getToken()) onSuccess();
        else if (result.reason !== 'session_changed') onSaveFailed?.(result);
        return result;
      })
      .finally(() => {
        if (loggingOut === attempt) loggingOut = null;
      });
    loggingOut = attempt;
    return attempt;
  }

  function dispose() {
    unsubscribe();
    invalidate();
  }

  return { capture, schedule, cancel, waitForWelcome, welcome, applyLogin, logout, dispose };
}
