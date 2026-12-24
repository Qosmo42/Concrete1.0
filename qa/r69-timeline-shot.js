/* -69 视觉：10 分钟专注 + 长时间暂停的色块，以及直接显示的心得。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const today = new Date();
  today.setHours(16, 32, 0, 0);
  const start = today.getTime();
  const base = store.get();
  store.replace({
    ...base,
    sessions: [
      {
        id: 'qa-r69-shot-paused', kind: 'focus', start, end: start + 277 * 60000, min: 10,
        taskId: '', taskTitle: '数学作业', tag: '学习', completed: false,
        memo: '先推公式，再检查第 3 步的边界条件；下次把草稿留在这条记录里。',
        pauses: [{ start: start + 10 * 60000, end: start + 277 * 60000 }],
      },
    ],
    timelineNotes: {},
  }, 'qa-r69-shot-seed');
  await sleep(600);
  registry.activate('calendar');
  await sleep(1400);
  const block = document.querySelector('.tl-stage .tl-block.tl-focus');
  if (!block) return { ok: false, error: 'no focus block' };
  const cap = await window.ff.capturePage();
  if (!cap.ok) return { ok: false, error: cap.error };
  const saved = await window.ff.savePng({ dataUrl: cap.dataUrl, name: 'r69-timeline-pause.png' });
  return {
    ok: !!saved.ok,
    saved,
    height: block.getBoundingClientRect().height,
    pauseHeight: block.querySelector('.tl-pause')?.getBoundingClientRect().height || 0,
    memo: block.querySelector('.tl-block-memo')?.textContent || '',
  };
})()
