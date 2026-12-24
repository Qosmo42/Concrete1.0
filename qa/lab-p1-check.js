// 实验室 P1 专项：流程模板、实验记录、仪器状态，全部只走本地数据。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const setVal = (node, value) => {
    node.value = value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  };

  store.replace({}, 'qa-lab-p1-reset');
  await sleep(300);
  registry.activate('pomodoro');
  await sleep(900);

  const root = document.querySelector('[data-lab="root"]');
  R.card = !!root;
  R.blockCount = root ? root.querySelectorAll('.lab-block').length : 0;

  setVal(root.querySelector('[data-lab="protocol-name"]'), '采样流程');
  setVal(root.querySelector('[data-lab="protocol-steps"]'), '离心 10\n孵育 30\n检测 5');
  root.querySelector('.lab-block .btn-primary').click();
  await sleep(400);
  R.protocol = store.get().tools.lab.protocols[0];
  R.protocolOk = !!R.protocol && R.protocol.name === '采样流程' && R.protocol.steps.length === 3;

  const use = root.querySelector('[data-lab-protocol] .lab-row-actions .btn-ghost');
  use.click();
  await sleep(400);
  R.wait = store.get().tools.wait;
  R.waitOk = R.wait.name === '采样流程' && R.wait.durationMin === 45 && R.wait.status === 'idle';

  setVal(root.querySelector('[data-lab="record-title"]'), '批次 A 采样');
  setVal(root.querySelector('[data-lab="record-batch"]'), 'A-01');
  setVal(root.querySelector('[data-lab="record-protocol"]'), R.protocol.id);
  root.querySelector('.lab-block:nth-child(2) .btn-primary').click();
  await sleep(400);
  R.record = store.get().tools.lab.experiments[0];
  R.recordStartOk = !!R.record && R.record.status === 'running' && R.record.title === '批次 A 采样';

  root.querySelector('.lab-record-row.is-running .btn-primary').click();
  await sleep(400);
  R.recordDone = store.get().tools.lab.experiments[0];
  R.recordDoneOk = R.recordDone.status === 'done' && R.recordDone.endedAt > 0;

  setVal(root.querySelector('[data-lab="instrument-name"]'), '离心机 1 号');
  root.querySelector('.lab-block:nth-child(3) .btn-primary').click();
  await sleep(400);
  R.instrument = store.get().tools.lab.instruments[0];
  R.instrumentOk = !!R.instrument && R.instrument.name === '离心机 1 号' && R.instrument.status === 'idle';

  root.querySelector('[data-lab-instrument] .lab-status-btn').click();
  await sleep(400);
  R.instrumentRunning = store.get().tools.lab.instruments[0].status;
  root.querySelector('[data-lab-instrument] .lab-status-btn').click();
  await sleep(400);
  R.instrumentDirty = store.get().tools.lab.instruments[0].status;

  R.ok = R.card && R.blockCount === 3 && R.protocolOk && R.waitOk
    && R.recordStartOk && R.recordDoneOk && R.instrumentOk
    && R.instrumentRunning === 'running' && R.instrumentDirty === 'dirty';
  return R;
})();
