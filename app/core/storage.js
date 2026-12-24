// 存储适配：桌面环境写到本地 JSON 文件（主进程原子写入），浏览器环境退回 localStorage。
// 上层只用 { load, save } 两个方法，换存储介质不影响业务代码。

const LOCAL_KEY = 'yantu-tomato.store.v2';

export function createStorage() {
  if (window.ff && typeof window.ff.loadStore === 'function') {
    return {
      kind: 'file',
      async load(expectedVersion) {
        const r = await window.ff.loadStore({ expectedVersion: expectedVersion || 0 });
        if (!r || !r.ok) return { text: null, error: (r && r.error) || '读取失败' };
        return {
          text: r.data || null,
          error: null,
          dir: r.path,
          backup: r.backup || '',
          corruptBackup: r.corruptBackup || '',
          corruptBackupFailed: !!r.corruptBackupFailed,
        };
      },
      async save(text, reason) {
        const r = await window.ff.saveStore(text, reason);
        if (!r || !r.ok) return { ok: false, error: (r && r.error) || '写入失败' };
        return { ok: true };
      },
    };
  }

  return {
    kind: 'browser',
    async load() {
      try {
        return { text: window.localStorage.getItem(LOCAL_KEY), error: null };
      } catch (e) {
        return { text: null, error: e.message };
      }
    },
    async save(text) {
      try {
        window.localStorage.setItem(LOCAL_KEY, text);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },
  };
}
