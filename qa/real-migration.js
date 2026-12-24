// 迁移验证：用真实存档副本启动，确认旧 notesMini 被丢弃、新字段默认关闭、引导不再弹。
(async () => {
  const s = window.__ff.store.get();
  const host = document.getElementById('dialog-host');
  return {
    version: s.version,
    guide: {
      hostVisible: !!(host && !host.hidden),
      hasGuideDialog: !!document.querySelector('.guide-dialog'),
      guideSeen: !!s.settings.app.guideSeen,
    },
    app: {
      notesAutoOpen: !!s.settings.app.notesAutoOpen,
      hasOldNotesMini: Object.prototype.hasOwnProperty.call(s.settings.app, 'notesMini'),
      keepDisplay: !!s.settings.app.keepDisplay,
      alwaysOnTop: !!s.settings.app.alwaysOnTop,
      openAtLogin: !!s.settings.app.openAtLogin,
    },
    counts: { tasks: s.tasks.length, sessions: s.sessions.length, notes: s.notes.length, deadlines: s.deadlines.length },
    timerStatus: s.timerState && s.timerState.status,
  };
})();
