// 极简事件总线。任何监听器抛错都不能拖垮其他监听器，这是"一个模块炸掉不影响别的模块"的基础。
export function createBus() {
  const map = new Map();

  function on(evt, fn) {
    if (typeof fn !== 'function') return () => {};
    let set = map.get(evt);
    if (!set) { set = new Set(); map.set(evt, set); }
    set.add(fn);
    return () => off(evt, fn);
  }

  function once(evt, fn) {
    const offFn = on(evt, (payload) => { offFn(); fn(payload); });
    return offFn;
  }

  function off(evt, fn) {
    const set = map.get(evt);
    if (set) {
      set.delete(fn);
      if (!set.size) map.delete(evt);
    }
  }

  function emit(evt, payload) {
    const set = map.get(evt);
    if (!set || !set.size) return;
    for (const fn of Array.from(set)) {
      try { fn(payload); } catch (e) { console.error('[bus:' + evt + ']', e); }
    }
  }

  return { on, once, off, emit };
}
