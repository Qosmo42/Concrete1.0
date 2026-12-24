// 读取本次启动实际采用的 GPU 开关，验证主进程在 app.whenReady 前已读到存档。
(async () => {
  const info = window.ff && typeof window.ff.info === 'function' ? await window.ff.info() : null;
  const stored = !!window.__ff.store.get().settings.app.gpuAcceleration;
  return {
    ok: !!(info && info.gpuAcceleration === stored && info.gpuCompositingDisabled === !stored),
    stored,
    launch: {
      gpuAcceleration: !!(info && info.gpuAcceleration),
      gpuCompositingDisabled: !!(info && info.gpuCompositingDisabled),
    },
  };
})()
