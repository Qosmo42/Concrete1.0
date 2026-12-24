const { contextBridge, ipcRenderer } = require('electron');
const on = (ch, cb) => ipcRenderer.on(ch, (_, d) => cb(d));
const inv = (ch, d) => ipcRenderer.invoke(ch, d);
contextBridge.exposeInMainWorld('gaks', {
  getSettings: () => inv('settings:get'),
  setSettings: s => inv('settings:set', s),
  versions: () => inv('versions'),
  setDiscord: v => inv('discord:set', v),
  accList: () => inv('acc:list'),
  accAddOffline: n => inv('acc:addOffline', n),
  accAddMS: () => inv('acc:addMS'),
  accSelect: id => inv('acc:select', id),
  accRemove: id => inv('acc:remove', id),
  cosGet: () => inv('cos:get'),
  cosSkinFile: (variant, b64) => inv('cos:skinFile', { variant, b64 }),
  cosSkinCopy: (variant, name) => inv('cos:skinCopy', { variant, name }),
  cosCape: capeId => inv('cos:cape', { capeId }),
  launch: o => inv('launch', o),
  modSearch: (query, version) => inv('mods:search', { query, version }),
  modInstall: (id, version) => inv('mods:install', { id, version }),
  modList: v => inv('mods:list', v),
  modRemove: (file, version) => inv('mods:remove', { file, version }),
  modFolder: v => inv('mods:folder', v),
  onProgress: cb => on('progress', cb),
  onStatus: cb => on('status', cb),
  onLog: cb => on('log', cb),
  onStarted: cb => on('started', cb),
  onClosed: cb => on('closed', cb)
});
