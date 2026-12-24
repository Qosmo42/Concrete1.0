// 单独检查各模块能否被解析加载，打印真实错误
(async () => {
  const out = {};
  const list = ['pomodoro', 'tasks', 'stats', 'weekly', 'ddl', 'forest', 'catalog', 'settings'];
  for (const id of list) {
    try {
      const m = await import('./modules/' + id + '/index.js');
      out[id] = { ok: true, def: !!(m && m.default), id: (m.default || {}).id };
    } catch (e) {
      out[id] = { ok: false, err: String(e && e.message ? e.message : e), stack: (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : '') };
    }
  }
  return out;
})();
