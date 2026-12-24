/* -68 视觉：便签双击后打开备注 / 心得编辑器。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const dk = (d) => {
    const x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  };
  const today = new Date();
  today.setHours(9, 0, 0, 0);
  const todayKey = dk(today);
  const base = store.get();
  store.replace({
    ...base,
    sessions: [
      { id: 'qa-r68-shot-focus', kind: 'focus', start: today.getTime() + 3 * 3600000, end: today.getTime() + 3 * 3600000 + 50 * 60000, min: 50, taskId: '', taskTitle: '写论文·方法部分', completed: true },
    ],
    timelineNotes: {
      [todayKey]: [
        { id: 'qa-r68-shot-note', start: 9 * 60 + 30, end: 10 * 60 + 30, text: '整理实验数据，顺手记下两个想法', color: 'amber', createdAt: Date.now(), memo: '先按旧方法搭了框架，明天换新参数试试。' },
      ],
    },
  }, 'qa-r68-shot-seed');
  await sleep(600);
  registry.activate('calendar');
  await sleep(1200);
  const block = document.querySelector('.tl-stage .tl-block.tl-note');
  if (!block) return { ok: false, error: 'no note block' };
  block.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await sleep(500);
  const memo = document.querySelector('.tl-memo');
  if (memo) {
    memo.value = '先按旧方法搭了框架，明天换新参数试试。\n注意温度不要超过 80℃，并记录两组对照。';
    memo.dispatchEvent(new Event('input', { bubbles: true }));
    memo.scrollIntoView({ block: 'center' });
  }
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 350))));
  const cap = await window.ff.capturePage();
  if (!cap.ok) return { ok: false, error: cap.error };
  const saved = await window.ff.savePng({ dataUrl: cap.dataUrl, name: 'r68-memo-editor.png' });
  return {
    ok: !!saved.ok,
    saved,
    font: block ? getComputedStyle(block.querySelector('.tl-block-title')).fontSize : '',
    memoHeight: memo ? getComputedStyle(memo).height : '',
  };
})()
