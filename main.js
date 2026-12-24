// Runs in the page's own world: during replay, the browser's alert/confirm/prompt boxes are answered OK
// instead of freezing the page until someone clicks them.
for (const k of ['alert', 'confirm', 'prompt']) {
  const orig = window[k];
  window[k] = function (msg, def) {
    if (!document.documentElement.dataset.clickReplay) return orig.apply(this, arguments);
    console.info(`[Click Recorder] auto-accepted ${k}:`, msg);
    return k === 'confirm' ? true : k === 'prompt' ? (def ?? '') : undefined;
  };
}
