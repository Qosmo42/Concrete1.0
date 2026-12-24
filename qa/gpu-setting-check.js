// GPU 硬件加速开关专项：设置页必须有开关，切换后写入 store，并返回当前启动是否启用 GPU 合成。
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false };
  try {
    // 从干净默认值起测，避免上一个用例留下 gpuAcceleration=true
    store.replace({}, 'qa-gpu-reset');
    await sleep(350);
    registry.activate('settings');
    for (let i = 0; i < 40 && !document.querySelector('.set-row'); i++) await sleep(100);
    await sleep(250);

    const rows = [...document.querySelectorAll('.set-row')];
    const row = rows.find((r) => (r.querySelector('.set-label')?.textContent || '').trim() === 'GPU 硬件加速');
    const input = row ? row.querySelector('input[type="checkbox"]') : null;
    const info = window.ff && typeof window.ff.info === 'function' ? await window.ff.info() : null;
    const initial = !!store.get().settings.app.gpuAcceleration;

    out.row = !!row;
    out.label = row ? row.querySelector('.set-label').textContent.trim() : null;
    out.desc = row ? row.querySelector('.set-desc')?.textContent.trim() : null;
    out.initial = initial;
    out.initialChecked = !!(input && input.checked);
    out.launch = {
      gpuAcceleration: !!(info && info.gpuAcceleration),
      gpuCompositingDisabled: !!(info && info.gpuCompositingDisabled),
    };
    if (!row || !input) throw new Error('GPU 硬件加速设置行不存在');

    // 关闭 -> 开启
    input.click();
    await sleep(500);
    const on = !!store.get().settings.app.gpuAcceleration;
    out.afterOn = on;
    out.checkedOn = input.checked;
    out.onToast = [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | ');

    // 开启 -> 关闭，确保能双向保存
    input.click();
    await sleep(500);
    const off = !!store.get().settings.app.gpuAcceleration;
    out.afterOff = off;
    out.checkedOff = input.checked;
    out.offToast = [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | ');

    out.ok = out.row && out.label === 'GPU 硬件加速' && out.initial === false
      && out.initialChecked === false && out.afterOn === true && out.checkedOn === true
      && out.afterOff === false && out.checkedOff === false;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
