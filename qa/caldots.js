// 月历月份圆点专项：用现有测试存档里的今日专注记录，确认有记录的月份出现圆点。
(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  registry.activate('stats');
  await sleep(400);
  const months = document.querySelector('[data-ref="calMonths"]');
  const data = months ? Array.from(months.querySelectorAll('button')) : [];
  return {
    months: data.length,
    dots: data.filter(b => b.classList.contains('has-data')).length,
    active: data.findIndex(b => b.classList.contains('is-active')),
    now: data.findIndex(b => b.classList.contains('is-now')),
    titles: data.filter(b => b.classList.contains('has-data')).map(b => b.title),
  };
})();
