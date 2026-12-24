// 把隔离测试存档的 GPU 硬件加速设为指定值，供下一次启动验证主进程开关。
(async () => {
  const { store } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const target = !store.get().settings.app.gpuAcceleration;
  store.commit('qa-gpu-set', (d) => { d.settings.app.gpuAcceleration = target; });
  await sleep(450);
  return { ok: store.get().settings.app.gpuAcceleration === target, target, value: store.get().settings.app.gpuAcceleration };
})()
