// 倒数日提醒：当天、前一天、前两天各提醒一次，同一个日期只弹一次，避免反复打扰。
// 触发时机是启动后、以及每 10 分钟检查一次；日期按本地日历算。
import { ddlState, dateKey, deadlineOccurrence } from './time.js';

const STORE_KEY = 'ff:ddl:reminded';

function readReminded() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) { return {}; }
}

function writeReminded(obj) {
  try {
    // 只保留最近 30 条，避免 localStorage 无限增长
    const keys = Object.keys(obj);
    if (keys.length > 30) {
      for (const k of keys.slice(0, keys.length - 30)) delete obj[k];
    }
    localStorage.setItem(STORE_KEY, JSON.stringify(obj));
  } catch (e) { /* 忽略 */ }
}

export function startDdlReminder(store, notify) {
  const reminded = readReminded();

  function check() {
    const data = store.get();
    const today = dateKey();
    const items = (data.deadlines || []).filter(x => x && x.date);

    for (const item of items) {
      // 每年重复的按今年的落位算；过了今年自动推到明年，不会一直显示「已过」
      const occ = deadlineOccurrence(item.date, item.annual, today);
      const st = ddlState(occ);
      if (st.diff !== 0 && st.diff !== 1 && st.diff !== 2) continue;
      const kind = st.diff === 0 ? 'today' : (st.diff === 1 ? 'before1' : 'before2');
      const key = today + ':' + item.id + ':' + kind;
      if (reminded[key]) continue;
      reminded[key] = 1;
      const body = st.diff === 0
        ? '今天就是「' + item.title + '」，别忘了。'
        : (st.diff === 1
          ? '明天是「' + item.title + '」，今天先收个尾。'
          : '后天是「' + item.title + '」，还剩两天，提前准备一下。');
      notify.notify({ title: '倒数日提醒', body }).catch(() => {});
    }
    writeReminded(reminded);
  }

  check();
  const timer = setInterval(check, 10 * 60 * 1000);
  return () => clearInterval(timer);
}
