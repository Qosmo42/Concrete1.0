/* 临时内存观察脚本：切到指定页面后保持进程不退出，供外部读取进程内存。
   MEM_PAGE 由调用方通过环境变量注入不方便，默认 noise；用完删除。 */
(async () => {
  const target = 'noise';
  await new Promise(r => setTimeout(r, 2600));
  if (window.__ff && window.__ff.registry) window.__ff.registry.activate(target);
  await new Promise(r => setTimeout(r, 12000));
  await new Promise(() => {});
})();
