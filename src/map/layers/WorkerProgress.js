// 主线程开始等待后才计空闲时间。只根据实际完成的批次或分块延续等待，
// 不为每条消息重设计时器。各任务独立的总时限仍由调用方控制。
export function createWorkerProgress(idleMs, onIdle) {
  let lastWork = 0;
  function mark() {
    lastWork = performance.now();
  }
  function wait(result) {
    let timer = setTimeout(check, idleMs);
    function check() {
      const remaining = lastWork + idleMs - performance.now();
      if (remaining > 0) timer = setTimeout(check, remaining);
      else onIdle();
    }
    return result.finally(() => clearTimeout(timer));
  }
  return { mark, wait };
}
