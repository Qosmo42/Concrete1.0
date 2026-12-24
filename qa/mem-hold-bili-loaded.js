/* 临时内存观察：B 站直播加载后切到任务页，供外部读取进程内存。用完删除。 */
(async () => {
  await new Promise(r => setTimeout(r, 2600));
  try { localStorage.setItem('ff:noise:tab', 'bili'); } catch (e) {}
  if (window.__ff && window.__ff.registry) window.__ff.registry.activate('noise');
  await new Promise(r => setTimeout(r, 900));
  const start = document.querySelector('[data-ref="startBili"]');
  if (start) start.click();
  await new Promise(r => setTimeout(r, 9000));
  if (window.__ff && window.__ff.registry) window.__ff.registry.activate('tasks');
  await new Promise(r => setTimeout(r, 5000));
  await new Promise(() => {});
})();
