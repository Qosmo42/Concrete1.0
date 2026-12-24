// 渲染层与主进程之间的唯一通道。只暴露明确列出的能力，不暴露 ipcRenderer 本体。
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...payload) => ipcRenderer.invoke(channel, ...payload);

contextBridge.exposeInMainWorld('ff', {
  isDesktop: true,

  // 本地数据文件
  loadStore: (opts) => invoke('store:load', opts),
  saveStore: (text, reason) => invoke('store:save', text, reason),
  dataGuardCheck: () => invoke('data:guard-check'),

  // 系统能力
  notify: (payload) => invoke('notify', payload),
  setTrayText: (text) => invoke('tray:text', text),
  setAlwaysOnTop: (on) => invoke('win:float', on),
  setTheme: (theme) => invoke('win:theme', theme),
  setOpenAtLogin: (on) => invoke('app:login', on),
  // 专注期间阻止系统休眠 / 息屏；暂停、休息、退出自动释放
  setKeepAwake: (on, mode) => invoke('power:keep-awake', !!on, mode),
  // 把计时状态同步给主进程，退出时用来判断是否要二次确认
  setTimerStatus: (status) => invoke('timer:status', status),
  // 专注中退出：主进程请渲染层弹应用内确认框，再把选择回传
  onQuitFocusConfirm: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = () => cb();
    ipcRenderer.on('ff:quit-focus-confirm', handler);
    return () => ipcRenderer.removeListener('ff:quit-focus-confirm', handler);
  },
  quitFocusChoice: (exit) => ipcRenderer.send('app:focus-quit-choice', !!exit),
  onQuitFocusClose: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = () => cb();
    ipcRenderer.on('ff:quit-focus-close', handler);
    return () => ipcRenderer.removeListener('ff:quit-focus-close', handler);
  },

  openExternal: (url) => invoke('app:open-external', url),

  // 天气：主进程抓取 MSN 天气页面，渲染层只拿清洗后的结构化数据
  weatherFetch: (force) => invoke('weather:fetch', !!force),

  // 备份 / 分享图
  exportWrite: (text) => invoke('data:export-write', text),
  importRead: (opts) => invoke('data:import-read', opts),
  revealData: () => invoke('data:reveal'),
  backupNow: (snapshot) => invoke('data:backup-now', typeof snapshot === 'string' ? snapshot : undefined),
  backupStatus: () => invoke('data:status'),
  backupList: () => invoke('data:backup-list'),
  backupRead: (name) => invoke('data:backup-read', name),
  savePng: (payload) => invoke('report:save-png', payload),
  capturePage: () => invoke('report:capture-page'),
  revealFile: (filePath) => invoke('file:reveal', filePath),

  // 全局快捷键：主进程把按键发过来，渲染层只负责执行
  setHotkeys: (on) => invoke('hotkey:set', on),
  onHotkey: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = (e, kind) => cb(kind);
    ipcRenderer.on('ff:hotkey', handler);
    return () => ipcRenderer.removeListener('ff:hotkey', handler);
  },

  // 托盘菜单控制计时：主进程发命令，渲染层执行
  onTrayCommand: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = (e, cmd) => cb(cmd);
    ipcRenderer.on('ff:tray-command', handler);
    return () => ipcRenderer.removeListener('ff:tray-command', handler);
  },

  // 便签小窗：主窗口是唯一写入方，小窗只发指令和读快照
  setNotesMini: (on) => invoke('notes:set-mini', !!on),
  notesMiniStatus: () => invoke('notes:mini-status'),
  notesMiniList: () => invoke('notes:mini-list'),
  notesMiniCommand: (cmd) => invoke('notes:mini-command', cmd),
  notesUiGet: () => invoke('notes:ui-get'),
  notesUiSet: (patch) => invoke('notes:ui-set', patch),
  pickNoteImage: () => invoke('notes:pick-image'),
  setWaitAlarmActive: (on) => invoke('wait:alarm', !!on),
  onNotesMiniState: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = (e, open) => cb(!!open);
    ipcRenderer.on('ff:notes-mini', handler);
    return () => ipcRenderer.removeListener('ff:notes-mini', handler);
  },
  onMiniNotes: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = (e, cmd) => cb(cmd);
    ipcRenderer.on('ff:mini-notes', handler);
    return () => ipcRenderer.removeListener('ff:mini-notes', handler);
  },
  // 主窗口处理完小窗指令后回执，主进程据此确认写入是否真的成功
  miniNotesAck: (requestId, result) => ipcRenderer.send('notes:mini-ack', { requestId: String(requestId || ''), result }),

  // 启动信息
  info: () => invoke('app:info'),
  // 显卡与渲染路径：设置页的「硬件加速」面板用；需要重启生效时由 gpuRestart 原地重启
  gpuInfo: () => invoke('app:gpu-info'),
  gpuRestart: () => invoke('app:gpu-restart'),
  onGpuState: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = (e, payload) => cb(payload);
    ipcRenderer.on('ff:gpu-state', handler);
    return () => ipcRenderer.removeListener('ff:gpu-state', handler);
  },
  // 是否已打包成桌面版（开机自启只有打包后才有意义）
  isPackaged: () => {
    try { return !!ipcRenderer.sendSync('app:packaged'); } catch (e) { return false; }
  },

  // 仅调试：主进程要求切换页面
  onQaGoto: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('qa:goto', (e, id) => cb(id));
  },
});
