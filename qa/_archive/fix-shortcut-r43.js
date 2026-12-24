const { app, shell } = require('electron');
const path = require('node:path');

app.whenReady().then(() => {
  const exe = process.env.TARGET_EXE;
  const lnk = process.env.TARGET_LNK;
  const icon = process.env.TARGET_ICON;
  const details = {
    target: exe,
    cwd: path.dirname(exe),
    description: 'TomaPlan · 专注 · 记录 · 生长',
    icon,
    iconIndex: 0,
    appUserModelId: 'com.tomaplan.app',
    toastActivatorClsid: '{6C6F7A52-2E31-4C88-9D5B-7A1E3F9B2D40}',
  };
  const ok = shell.writeShortcutLink(lnk, 'update', details);
  let read = null;
  try { read = shell.readShortcutLink(lnk); } catch (e) { read = { error: e.message }; }
  console.log(JSON.stringify({ ok, read }, null, 2));
  app.quit();
});
