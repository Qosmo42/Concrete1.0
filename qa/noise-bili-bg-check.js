// B 站“保留后台播放”开关验证：勾选后切走不释放；取消后隐藏状态立即释放。
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  try { localStorage.setItem('ff:noise:keep-bili-bg', '1'); } catch (e) { /* 忽略 */ }
  try { localStorage.setItem('ff:noise:tab', 'bili'); } catch (e) { /* 忽略 */ }
  registry.activate('noise');
  await sleep(900);
  const startBtn = document.querySelector('[data-ref="startBili"]');
  if (!startBtn) return { ok: false, reason: '没有 B 站加载按钮' };
  startBtn.click();
  await sleep(9000);
  const loaded = !!document.querySelector('.noise-frame');
  registry.activate('tasks');
  await sleep(2600);
  const keptHidden = !!document.querySelector('.noise-frame');
  const keep = document.querySelector('[data-ref="keepBili"]');
  if (keep) {
    keep.checked = false;
    keep.dispatchEvent(new Event('change'));
  }
  await sleep(500);
  const releasedAfterUncheck = !document.querySelector('.noise-frame');
  try { localStorage.setItem('ff:noise:keep-bili-bg', '0'); } catch (e) { /* 忽略 */ }
  registry.activate('noise');
  await sleep(800);
  return { ok: loaded && keptHidden && releasedAfterUncheck, loaded, keptHidden, releasedAfterUncheck };
})();
