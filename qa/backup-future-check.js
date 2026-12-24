// 未来日期每日备份不应无限堆积：最多仍保留 14 份，最老的一份被挤掉。
(async () => {
  const R = {};
  R.status = await window.ff.backupStatus();
  R.future = await window.ff.backupRead('store-2027-01-01.json');
  R.oldest = await window.ff.backupRead('store-2026-11-02.json');
  R.futureKept = R.future.ok === true;
  R.oldestEvicted = R.oldest.ok === false;
  R.ok = R.futureKept && R.oldestEvicted;
  return R;
})();
