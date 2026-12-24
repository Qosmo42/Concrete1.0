// 重复任务：模板按天/按周自动生成当天任务，且同一周期只生成一次。
// 只做数据副作用，不依赖任务页是否打开；boot 启动时调用一次，之后每分钟检查跨天。
import { makeTask } from './model.js';
import { dateKey, pad2, WEEK_CN } from './time.js';

/** ISO 周键：2026-W46。同一周内重复任务只生成一次。 */
export function isoWeekKey(input = Date.now()) {
  const d = input instanceof Date ? input : new Date(input);
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  const target = new Date(Date.UTC(y, m, day));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((target - yearStart) / 86400000) + 1) / 7);
  return target.getUTCFullYear() + '-W' + pad2(week);
}

export function templateRuleText(t) {
  if (!t) return '';
  if (t.repeat === 'weekly') return '每周' + WEEK_CN[Math.min(6, Math.max(0, t.weekday))];
  return '每天';
}

/**
 * 生成当前周期应出现的重复任务，返回生成数量。
 * 是否已生成用模板上的 lastSpawnKey 判断；另外兜底检查当天是否已有同模板任务。
 */
export function spawnDueTemplates(store, now = Date.now()) {
  const data = store.get();
  const templates = Array.isArray(data.taskTemplates) ? data.taskTemplates : [];
  const currentTasks = Array.isArray(data.tasks) ? data.tasks : [];
  if (!templates.length) return 0;

  const today = dateKey(now);
  const week = isoWeekKey(now);
  const weekday = new Date(now).getDay();
  const due = [];

  for (const t of templates) {
    if (!t || !t.enabled || !t.id || !t.title) continue;
    if (t.repeat === 'weekly' && Number(t.weekday) !== weekday) continue;

    const key = t.repeat === 'weekly' ? week : today;
    // 用户明确跳过当前周期：这一轮不再生成，下一轮自动失效
    if (t.skipKey === key) continue;
    if (t.lastSpawnKey === key) continue;

    // 兜底：模板键可能因旧版本/异常中断没写上，但任务已经存在时不再重复生成
    const exists = currentTasks.some(x => x.templateId === t.id && x.templateDate === today);
    if (exists) continue;

    // 未完成的旧任务自动结转：不新建一条，直接把原来那条挪到今天
    const carry = currentTasks
      .filter(x => x.templateId === t.id && !x.done && x.templateDate && x.templateDate < today)
      .sort((a, b) => String(b.templateDate).localeCompare(String(a.templateDate)))[0];

    due.push({
      templateId: t.id,
      key,
      carryId: carry ? carry.id : null,
      task: carry ? null : makeTask({
        title: t.title,
        tag: t.tag,
        estPomodoros: t.estPomodoros,
        templateId: t.id,
        templateDate: today,
        planDate: today,
      }),
    });
  }

  if (!due.length) return 0;

  store.commit('template:spawn', (d) => {
    if (!Array.isArray(d.tasks)) d.tasks = [];
    if (!Array.isArray(d.taskTemplates)) d.taskTemplates = [];
    for (const item of due) {
      const tpl = d.taskTemplates.find(x => x.id === item.templateId);
      if (tpl) tpl.lastSpawnKey = item.key;
      if (item.carryId) {
        const old = d.tasks.find(x => x.id === item.carryId);
        if (old) {
          old.templateDate = today;
          old.planDate = today;
          // 结转的是“今天这一次”，模板改过标题/标签/预计数后要同步，
          // 否则任务还挂着昨天的旧标题，和模板行对不上。
          if (tpl) {
            old.title = tpl.title;
            old.tag = tpl.tag;
            old.estPomodoros = tpl.estPomodoros;
          }
        }
        continue;
      }
      if (item.task) d.tasks.unshift(item.task);
    }
  });
  return due.length;
}

/** 手动清理：删掉 7 天前已完成的重复任务，专注记录与统计不受影响 */
export function pruneDoneTemplateTasks(store, days = 7, now = Date.now()) {
  const cutoff = now - Math.max(1, Number(days) || 7) * 86400000;
  const data = store.get();
  const ids = (Array.isArray(data.tasks) ? data.tasks : [])
    .filter(t => t.templateId && t.done && (Number(t.doneAt) || Number(t.createdAt) || 0) < cutoff)
    .map(t => t.id);
  if (!ids.length) return 0;
  store.commit('template:prune', (d) => {
    d.tasks = (Array.isArray(d.tasks) ? d.tasks : []).filter(t => !ids.includes(t.id));
  });
  return ids.length;
}

/** 启动时生成 + 每分钟跨天检查。返回清理函数。 */
export function startTaskTemplates(store, bus) {
  let day = dateKey();
  const run = (reason) => {
    const count = spawnDueTemplates(store);
    if (count && bus) bus.emit('template:spawned', { count, reason });
    return count;
  };
  run('boot');

  const h = setInterval(() => {
    const next = dateKey();
    if (next === day) return;
    day = next;
    // 跨天即使没有生成新任务（比如没有重复模板），也要广播一次 data：
    // 任务页的“今日完成”、专注页的“今天已完成”、统计页的“今天”都要换到新的一天。
    const count = run('daychange');
    if (!count && bus) bus.emit('data', 'daychange');
  }, 60 * 1000);

  return () => clearInterval(h);
}
