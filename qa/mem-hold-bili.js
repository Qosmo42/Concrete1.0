/* 临时内存观察脚本：打开 B 站直播页后切到任务页并保持进程，供外部读取进程内存。
   用完删除。 */
(async () => {
  await new Promise(r => setTimeout(r, 2600));
  try { localStorage.setItem('ff:noise:tab', 'bili'); } catch (e) {}
  if (window.__ff && window.__ff.registry) window.__ff.registry.activate('noise');
  await new Promise(r => setTimeout(r, 9000));
  if (window.__ff && window.__ff.registry) window.__ff.registry.activate('tasks');
  await new Promise(r => setTimeout(r, 5000));
  await new Promise(() => {});
})();
