// Fake chrome.* so the extension's scripts run in a plain page for testing.
// Storage lives in sessionStorage so it survives reloads and same-site page changes, like the real thing.
const read = () => JSON.parse(sessionStorage.getItem('stub') || '{}');
const write = d => sessionStorage.setItem('stub', JSON.stringify(d));
Object.defineProperty(window, 'data', { get: read });
window.seed = o => write({ ...read(), ...o });
window.msgs = [];
const changeListeners = [];
const fire = ch => Object.keys(ch).length && changeListeners.forEach(f => setTimeout(() => f(ch, 'local')));
let listener;
window.chrome = {
  storage: {
    local: {
      get: async k => { const d = read(); return Object.fromEntries([].concat(k).filter(x => x in d).map(x => [x, d[x]])); },
      set: async o => { const d = read(), ch = {}; for (const [k, v] of Object.entries(o)) { ch[k] = { oldValue: d[k], newValue: structuredClone(v) }; d[k] = v; } write(d); fire(ch); },
      remove: async k => { const d = read(), ch = {}; for (const x of [].concat(k)) if (x in d) { ch[x] = { oldValue: d[x] }; delete d[x]; } write(d); fire(ch); },
    },
    onChanged: { addListener: f => changeListeners.push(f) },
  },
  runtime: {
    onMessage: { addListener: f => (listener = f) },
    sendMessage: async m => (msgs.push(m), m.hello ? 7 : undefined),
    getURL: p => '../' + p,
  },
  tabs: { query: async () => [{ id: 7 }], sendMessage: async (id, m) => msgs.push(m), create: o => msgs.push(o) },
  commands: { getAll: cb => cb([{ name: 'toggleRecord', shortcut: 'Alt+Shift+R' }, { name: 'togglePlay', shortcut: 'Alt+Shift+P' }]) },
};
window.cmd = c => listener({ cmd: c }, null, () => {});
window.log = x => sessionStorage.setItem('log', (sessionStorage.getItem('log') || '') + x + '\n');
