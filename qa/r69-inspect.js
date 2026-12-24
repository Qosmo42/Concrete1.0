(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const day = new Date();
  day.setHours(16, 32, 0, 0);
  const start = day.getTime();
  const base = store.get();
  store.replace({
    ...base,
    sessions: [{
      id: 'qa-r69-inspect', kind: 'focus', start, end: start + 277 * 60000, min: 10,
      taskId: '', taskTitle: '数学作业', tag: '学习', completed: false,
      memo: '先推公式，再检查第 3 步的边界条件；下次把草稿留在这条记录里。',
      pauses: [{ start: start + 10 * 60000, end: start + 277 * 60000 }],
    }],
    timelineNotes: {},
  }, 'qa-r69-inspect');
  await sleep(500);
  registry.activate('calendar');
  await sleep(1000);
  const block = document.querySelector('.tl-block.tl-focus');
  const band = block.querySelector('.tl-pause');
  const label = block.querySelector('.tl-pause-label');
  const bs = getComputedStyle(block);
  const ps = getComputedStyle(band);
  const ls = label ? getComputedStyle(label) : null;
  return {
    blockRect: block.getBoundingClientRect().toJSON(),
    bandRect: band.getBoundingClientRect().toJSON(),
    labelRect: label ? label.getBoundingClientRect().toJSON() : null,
    bandStyle: {
      display: ps.display, opacity: ps.opacity, zIndex: ps.zIndex, position: ps.position,
      top: ps.top, height: ps.height, backgroundImage: ps.backgroundImage,
      backgroundColor: ps.backgroundColor, borderTop: ps.borderTop,
    },
    labelStyle: ls ? { display: ls.display, opacity: ls.opacity, color: ls.color, zIndex: ls.zIndex, font: ls.fontSize } : null,
    blockStyle: { background: bs.background, opacity: bs.opacity, overflow: bs.overflow, zIndex: bs.zIndex, position: bs.position },
    labelText: label ? label.textContent : '',
  };
})()
