(async () => {
  const { timer, store } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  store.replace({}, 'hotkey-reset');
  await sleep(300);
  const before = timer.snapshot();
  await sleep(20000);
  const afterStart = timer.snapshot();
  await sleep(5000);
  const afterPause = timer.snapshot();
  return {
    before: { status: before.status, kind: before.kind },
    afterStart: { status: afterStart.status, kind: afterStart.kind, elapsed: Math.round(afterStart.elapsedMs / 1000) },
    afterPause: { status: afterPause.status, kind: afterPause.kind, elapsed: Math.round(afterPause.elapsedMs / 1000) },
  };
})();
