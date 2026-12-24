// 实时展台和城市共用 WebGLRenderer。最多只读回一帧，不在 GPU 忙时堆积预览。
// 明确调用 renderFrame() 的截图流程仍可立即获得画面。
export function createStudioReadback(renderer, present) {
  const gl = renderer?.getContext?.();
  let enabled = Boolean(gl?.PIXEL_PACK_BUFFER && gl.bindBuffer && renderer.readRenderTargetPixelsAsync);
  let pending = false;
  let revision = 0;

  function submit(target, pixels) {
    if (!enabled || pending || gl.isContextLost?.()) return false;
    const serial = revision;
    pending = true;
    // Three r174 在异步方法的第一个 await 前提交复制。它会在取数据时重新绑定
    // 自己的缓冲，所以这里可立刻解除绑定，避免影响主场景或其他展台的同步读取。
    try {
      const task = renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height, pixels);
      task.then((result) => {
        pending = false;
        if (result !== pixels) enabled = false;
        else if (serial === revision) present();
      }).catch(() => {
        pending = false;
        enabled = false;
      });
      return true;
    } catch {
      pending = false;
      enabled = false;
      return false;
    } finally {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    }
  }

  return {
    submit,
    get pending() { return pending; },
    invalidate() { revision++; },
  };
}

// WebGL 的链接有可能还在异步进行。立即删除刚提交的程序会使部分驱动
// 在完成时访问失效句柄。换车时先摘下模型，等这批程序就绪再释放旧材质。
export function studioProgramsReady(programs) {
  return !programs || programs.every(p => !p.program || p.isReady?.() !== false);
}

export function releaseAfterCompile(programs, release) {
  if (studioProgramsReady(programs)) return release();
  const until = performance.now() + 1500;
  function check() {
    if (performance.now() >= until || studioProgramsReady(programs)) release();
    else setTimeout(check, 16);
  }
  setTimeout(check, 16);
}
