// 唯一状态容器。所有模块通过 commit(reason, mutator) 改数据，改完统一落盘并广播，
// 避免多处各自 setState 导致"谁改的说不清"。
import { defaultData, normalizeData, SCHEMA_VERSION } from './model.js';

export function createStore({ bus, storage }) {
  let state = defaultData();
  let ready = false;
  let dirty = false;
  let saveTimer = null;
  let saving = false;
  let failures = 0;
  let lastSavedAt = 0;
  let loadError = null;
  // 每次真正改数据都 +1：保存是异步的，落盘期间可能又有新改动，
  // 只有保存期间没有新改动时才能把 dirty 清掉，否则会静默丢掉最后一笔修改。
  let changeSeq = 0;
  // 恢复 / 清空 / 导入是覆盖式写入：把 reason 带到主进程，强制写前快照。
  let forcedSnapshotReason = '';
  let forcedSnapshotSeq = 0;
  function rememberSnapshotReason(reason) {
    if (reason === 'import' || reason === 'restore' || reason === 'reset') {
      forcedSnapshotReason = reason;
      forcedSnapshotSeq++;
    }
  }

  const SAVE_DEBOUNCE = 500;
  const RETRY_DELAY = 6000;

  function scheduleSave(delay = SAVE_DEBOUNCE) {
    dirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; flush(); }, delay);
  }

  async function persist() {
    // 正在落盘时不要并发写同一个文件；等在途保存结束后由 finally 补一次。
    if (saving) return;
    saving = true;
    const seqAtStart = changeSeq;
    const reasonSeqAtStart = forcedSnapshotSeq;
    const saveReason = forcedSnapshotReason || 'save';
    let payload;
    try {
      payload = JSON.stringify(state);
    } catch (e) {
      saving = false;
      bus.emit('store:error', { message: '数据序列化失败：' + e.message });
      return;
    }
    try {
      const r = await storage.save(payload, saveReason);
      if (r && r.ok) {
        const changedDuringSave = seqAtStart !== changeSeq;
        // 保存期间又有改动：这份 payload 已经旧了，继续保持 dirty，稍后再存一遍
        dirty = changedDuringSave;
        if (forcedSnapshotSeq === reasonSeqAtStart) forcedSnapshotReason = '';
        failures = 0;
        lastSavedAt = Date.now();
        bus.emit('store:saved', { at: lastSavedAt });
      } else {
        failures++;
        bus.emit('store:error', { message: (r && r.error) || '保存失败' });
        if (failures <= 3) scheduleSave(RETRY_DELAY);
      }
    } catch (e) {
      failures++;
      bus.emit('store:error', { message: e.message });
      if (failures <= 3) scheduleSave(RETRY_DELAY);
    } finally {
      saving = false;
      if (dirty && !saveTimer) scheduleSave(0);
    }
  }

  function flush() {
    if (!ready) return;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    persist();
  }

  // 等当前状态真正写进 store.json 后再返回：备份前调用，避免手动备份读到 500ms 前的旧文件。
  async function flushNow() {
    if (!ready) return false;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    for (let i = 0; i < 3; i++) {
      while (saving) await new Promise((r) => setTimeout(r, 20));
      if (!dirty) return true;
      await persist();
    }
    while (saving) await new Promise((r) => setTimeout(r, 20));
    return !dirty;
  }

  async function load() {
    let r = null;
    let blockSave = false;
    let legacyChallengeCompleted = false;
    try {
      r = await storage.load(SCHEMA_VERSION);
    } catch (e) {
      // 读盘本身失败（权限、占用、磁盘异常）：此时原文件可能还在，绝不能拿空白数据去覆盖它
      loadError = '本地数据读取失败：' + (e && e.message ? e.message : e);
      state = defaultData();
      ready = false;
      bus.emit('store:error', { message: loadError });
      bus.emit('store:ready', { data: state, error: loadError });
      return state;
    }
    loadError = r && r.error ? r.error : null;
    if (r && r.backup) bus.emit('store:preupgrade', { file: r.backup });

    if (r && r.text) {
      let parsed = null;
      try {
        parsed = JSON.parse(r.text);
      } catch (e) {
        if (r && r.corruptBackupFailed) {
          // 损坏文件连备份都没写成：此时不能启用可写空白数据，否则原文件会被第一次自动保存覆盖
          blockSave = true;
          loadError = '数据文件损坏，且原文件备份失败，已进入只读保护；请先手动复制 store.json 再处理';
        } else {
          const saved = r && r.corruptBackup ? '（原文件已备份到 ' + r.corruptBackup + '）' : '（原文件已尽量备份，可在设置里恢复）';
          loadError = '数据文件损坏，已启用空白数据' + saved;
        }
        bus.emit('store:error', { message: loadError });
      }
      if (parsed) {
        try {
          const rawChallenges = parsed.garden && parsed.garden.challenges;
          legacyChallengeCompleted = !!(rawChallenges && typeof rawChallenges === 'object'
            && Object.prototype.hasOwnProperty.call(rawChallenges, 'completed'));
          const { data, dropped } = normalizeData(parsed);
          state = data;
          if (dropped) bus.emit('store:repaired', { dropped });
        } catch (e) {
          // 结构异常到规范化都失败：先不自动落盘，避免把原文件覆盖成空白
          loadError = '数据校验失败，已进入只读保护：' + (e && e.message ? e.message : e);
          state = defaultData();
          blockSave = true;
          bus.emit('store:error', { message: loadError });
        }
      } else {
        state = defaultData();
      }
    } else {
      state = defaultData();
      if (r && r.error) blockSave = true;
    }

    ready = !blockSave;
    // 旧挑战的 completed 字段已经不再读取；读档时若发现它，主动落盘一次把它从
    // store.json 里物理删掉，避免用户每次备份还带着一坨无效数据。
    if (ready && legacyChallengeCompleted) scheduleSave(0);
    if (!ready) {
      // 读盘报错但没有文本：同样不自动保存，等待用户处理原文件
      bus.emit('store:error', { message: loadError || '本地数据读取失败，本次不会自动保存' });
    }
    if (state.version !== SCHEMA_VERSION) state.version = SCHEMA_VERSION;
    bus.emit('store:ready', { data: state, error: loadError });
    return state;
  }

  /**
   * 修改数据。mutator 拿到的就是内部状态对象，可直接改。
   * 任何抛错都会被捕获并回滚（用快照恢复），保证数据不会停在半改状态。
   */
  function commit(reason, mutator) {
    if (!ready) {
      bus.emit('store:error', { message: '当前处于只读保护，修改未生效；请先处理 store.json' });
      return false;
    }
    let snapshot = null;
    let snapshotText = '';
    try {
      // structuredClone 在 Chromium 里由 C++ 复制对象图，比 JSON 往返快很多；
      // 回滚语义不变，只有在它不可用时才退回 JSON 快照。
      snapshot = typeof structuredClone === 'function' ? structuredClone(state) : null;
      if (!snapshot) snapshotText = JSON.stringify(state);
    } catch (e) {
      try { snapshotText = JSON.stringify(state); } catch (e2) { /* 忽略：无法快照时仍允许修改 */ }
    }

    try {
      mutator(state);
    } catch (e) {
      console.error('[store] commit failed:', reason, e);
      if (snapshot) {
        state = snapshot;
      } else if (snapshotText) {
        try { state = JSON.parse(snapshotText); } catch (e2) { /* 忽略 */ }
      }
      bus.emit('store:error', { message: '操作未生效：' + (e && e.message ? e.message : e) });
      return false;
    }

    rememberSnapshotReason(reason);
    scheduleSave();
    changeSeq++;
    bus.emit('data', reason);
    bus.emit('data:' + reason, state);
    return true;
  }

  /**
   * 静默提交：只改数据 + 落盘，不广播 data 事件。
   * 用于计时器每分钟的补存这类"高频但不需要界面重绘"的写入。
   */
  function commitSilent(reason, mutator) {
    if (!ready) return false;
    try {
      mutator(state);
    } catch (e) {
      console.error('[store] silent commit failed:', reason, e);
      return false;
    }
    scheduleSave();
    changeSeq++;
    return true;
  }

  function get() { return state; }

  function replace(rawData, reason = 'replace') {
    if (!ready) {
      bus.emit('store:error', { message: '当前处于只读保护，恢复未生效；请先处理 store.json' });
      return state;
    }
    const { data } = normalizeData(rawData);
    state = data;
    dirty = true;
    changeSeq++;
    rememberSnapshotReason(reason);
    scheduleSave(0);
    bus.emit('data', reason);
    bus.emit('data:' + reason, state);
    return data;
  }

  function snapshotText() {
    return JSON.stringify(state, null, 2);
  }

  function meta() {
    return { ready, dirty, lastSavedAt, loadError, kind: storage.kind };
  }

  // 离开页面 / 切到后台时立刻落盘，避免最后几秒操作丢失
  window.addEventListener('beforeunload', () => flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('blur', () => { if (dirty) flush(); });

  return { load, commit, commitSilent, get, replace, flush, flushNow, snapshotText, meta };
}
