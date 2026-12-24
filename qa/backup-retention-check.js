// 备份 14 天保留专项：边界日保留、窗口外删除、手动/升级前按 mtime、列表上限 30、本地时间命名。
(async () => {
  const R = {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const time = await import('app://local/core/time.js');
  const today = time.dateKey();
  const todayDigits = today.replace(/-/g, '');
  const dkey = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    return 'store-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
  };
  const ddigits = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    return '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  };
  // 保留窗口 = 今天起往前 14 天（含今天），边界是 today-13
  const expectDays = [];
  for (let i = 0; i < 14; i++) expectDays.push(dkey(i));

  R.status0 = await window.ff.backupStatus();
  R.list0 = await window.ff.backupList();
  R.retention = R.status0.retentionDays === 14 && R.list0.retentionDays === 14;

  const names0 = (R.list0.files || []).map(f => f.name);
  // 列表有 30 条上限，老文件可能不在列表里 —— 用 backupRead 判断是否真的被清掉
  const gone20 = await window.ff.backupRead(dkey(20));
  const gone25 = await window.ff.backupRead(dkey(25));
  R.oldDailyGone = gone20.ok === false && gone25.ok === false;
  R.boundaryDailyKept = (await window.ff.backupRead(dkey(13))).ok === true;
  const reads0 = await Promise.all(expectDays.map(n => window.ff.backupRead(n)));
  R.dailyCount14 = reads0.every(x => x.ok === true);

  R.oldManualRead = await window.ff.backupRead('store-manual-' + ddigits(20) + '1010.json');
  R.oldManualGone = R.oldManualRead.ok === false;
  R.boundaryManualRead = await window.ff.backupRead('store-manual-' + ddigits(13) + '1200.json');
  R.boundaryManualKept = R.boundaryManualRead.ok === true;

  R.listCap = (R.list0.files || []).length <= 30;
  R.totalCount = R.status0.count;
  R.totalMatches = R.status0.count === (R.list0.files || []).length || R.list0.files.length === 30;

  R.newBackup = await window.ff.backupNow();
  const fileName = String(R.newBackup.filePath || '').split(/[\\/]/).pop();
  const m = /^store-manual-(\d{12,17})\.json$/.exec(fileName);
  R.localFileName = !!m && m[1].slice(0, 8) === todayDigits;
  R.newBackupName = fileName;
  R.list1 = await window.ff.backupList();
  R.status1 = await window.ff.backupStatus();
  R.newInList = (R.list1.files || []).some(f => f.name === fileName);
  // 列表最多 30 条，不能拿列表长度反推实际份数；逐个读取 14 个窗口内日期更可靠
  const reads = await Promise.all(expectDays.map(n => window.ff.backupRead(n)));
  R.dailyReads = expectDays.map((n, i) => ({ n, ok: reads[i].ok }));
  R.still14AfterBackup = reads.every(x => x.ok === true);
  R.totalAfter = R.status1.count >= R.status0.count;
  R.noFutureDaily = !(R.list1.files || []).some(f => f.kind === 'daily' && f.name > 'store-' + today + '.json');

  R.ok = !!(
    R.retention
    && R.oldDailyGone && R.boundaryDailyKept && R.dailyCount14
    && R.oldManualGone && R.boundaryManualKept
    && R.listCap && R.totalMatches
    && R.localFileName && R.newBackup.ok && R.newInList && R.still14AfterBackup && R.totalAfter && R.noFutureDaily
  );

  R.checks = [
    ['retention-14', R.retention],
    ['old-daily-gone', R.oldDailyGone],
    ['boundary-daily-kept', R.boundaryDailyKept],
    ['daily-count-14', R.dailyCount14],
    ['old-manual-gone', R.oldManualGone],
    ['boundary-manual-kept', R.boundaryManualKept],
    ['list-cap-30', R.listCap],
    ['count-matches-list', R.totalMatches],
    ['local-time-name', R.localFileName],
    ['new-backup-ok', R.newBackup.ok],
    ['new-in-list', R.newInList],
    ['still-14-after-backup', R.still14AfterBackup],
    ['total-not-decreased', R.totalAfter],
    ['no-future-daily', R.noFutureDaily],
  ].map(([name, pass]) => ({ name, pass: !!pass, detail: '' }));

  await sleep(50);
  return R;
})();
