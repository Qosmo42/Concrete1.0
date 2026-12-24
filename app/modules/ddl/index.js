// 倒数日 / DDL 模块：项目截止、会议、交付节点、检查等关键日期的倒计时。
import { el, clear, toast, onClick } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { dateKey, ddlState, fmtDateLong, fmtDay, addDays, keyToTime, deadlineOccurrence, dayDiff } from '../../core/time.js';
import { makeDeadline } from '../../core/model.js';

const QUICK_TITLES = ['项目截止', '会议汇报', '交付节点', '阶段检查', '复盘总结', '重要约会'];

/** 恢复备份 / 存档替换的瞬间 deadlines 可能不是数组 */
const deadlinesOf = (data) => (data && Array.isArray(data.deadlines) ? data.deadlines : []);

export default {
  id: 'ddl',
  title: '倒数日',
  icon: 'calendar',
  order: 4,
  canDisable: true,
  styles: ['./modules/ddl/view.css'],

  mount(root, ctx) {
    const today = dateKey();
    const defaultDate = dateKey(addDays(keyToTime(today), 7));

    root.append(el('div', { class: 'page ddl-page' }, [
      el('header', { class: 'page-head' }, [
        el('h1', { text: '倒数日' }),
        el('p', { text: '把截止日期摆在眼前，比在脑子里反复惦记更有用。' }),
      ]),

      el('div', { class: 'card card-pad ddl-add' }, [
        el('div', { class: 'add-row' }, [
          el('input', { class: 'input', placeholder: '什么事？例如：项目方案最终版', maxlength: '80', 'data-ref': 'title' }),
          el('input', { class: 'input', type: 'date', value: defaultDate, 'data-ref': 'date' }),
          el('label', { class: 'ddl-range' }, [
            el('input', { type: 'checkbox', 'data-ref': 'range' }),
            el('span', { text: '连续多天' }),
          ]),
          el('label', { class: 'ddl-annual' }, [
            el('input', { type: 'checkbox', 'data-ref': 'annual' }),
            el('span', { text: '每年重复' }),
          ]),
          el('button', { class: 'btn btn-primary', 'data-ref': 'add' }, [
            el('span', { html: icon('plus') }), el('span', { text: '添加' }),
          ]),
        ]),
        el('div', { class: 'ddl-range-row', 'data-ref': 'rangeRow', hidden: true }, [
          el('span', { class: 'ddl-range-label', text: '结束日期' }),
          el('input', { class: 'input', type: 'date', 'data-ref': 'endDate' }),
          el('span', { class: 'ddl-range-hint', 'data-ref': 'rangeHint', text: '开始日倒数，结束日结束；最多 366 天' }),
        ]),
        el('div', { class: 'quick-row' }, [
          el('span', { class: 'quick-label', text: '常用：' }),
          el('div', { class: 'quick-chips', 'data-ref': 'quick' }, QUICK_TITLES.map(t => el('button', { class: 'chip chip-sm', dataset: { q: t }, text: t }))),
        ]),
      ]),

      el('div', { class: 'card ddl-list-card' }, [
        el('div', { class: 'card-head list-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('calendar') }), el('span', { text: '重要日期' })]),
          el('span', { class: 'card-sub', 'data-ref': 'summary', text: '' }),
        ]),
        el('div', { class: 'ddl-list', 'data-ref': 'list' }),
      ]),
    ]));

    const refs = {
      title: root.querySelector('[data-ref="title"]'),
      date: root.querySelector('[data-ref="date"]'),
      range: root.querySelector('[data-ref="range"]'),
      rangeRow: root.querySelector('[data-ref="rangeRow"]'),
      endDate: root.querySelector('[data-ref="endDate"]'),
      annual: root.querySelector('[data-ref="annual"]'),
      add: root.querySelector('[data-ref="add"]'),
      quick: root.querySelector('[data-ref="quick"]'),
      list: root.querySelector('[data-ref="list"]'),
      summary: root.querySelector('[data-ref="summary"]'),
    };

    function syncRangeForm() {
      const on = !!(refs.range && refs.range.checked);
      if (refs.rangeRow) refs.rangeRow.hidden = !on;
      if (refs.endDate) refs.endDate.disabled = !on;
      if (refs.annual) {
        refs.annual.disabled = on;
        if (on) refs.annual.checked = false;
      }
      if (on && refs.endDate) {
        const start = refs.date && refs.date.value;
        refs.endDate.min = start || '';
        if (!refs.endDate.value || (start && refs.endDate.value < start)) {
          refs.endDate.value = start ? dateKey(addDays(keyToTime(start), 1)) : '';
        }
      }
    }

    function submitAdd() {
      const title = refs.title.value.trim();
      const date = refs.date.value;
      if (!title) { refs.title.focus(); toast('先写一句这是什么日子'); return; }
      if (!date) { refs.date.focus(); toast('选一个日期'); return; }
      let endDate = '';
      if (refs.range && refs.range.checked) {
        endDate = refs.endDate.value;
        if (!endDate) { refs.endDate.focus(); toast('选范围结束日期'); return; }
        if (endDate < date) { refs.endDate.focus(); toast('结束日期不能早于开始日期'); return; }
        if (dayDiff(date, endDate) + 1 > 366) { refs.endDate.focus(); toast('范围最多 366 天'); return; }
      }
      const item = makeDeadline({
        title,
        date,
        endDate,
        annual: !!(refs.annual && refs.annual.checked && !endDate),
      });
      if (!item) { toast('日期不合法，换一个试试'); return; }
      ctx.save('ddl:add', (d) => {
        if (!Array.isArray(d.deadlines)) d.deadlines = [];
        d.deadlines.push(item);
      });
      refs.title.value = '';
      if (refs.annual) refs.annual.checked = false;
      if (refs.range) refs.range.checked = false;
      if (refs.endDate) refs.endDate.value = '';
      syncRangeForm();
      refs.title.focus();
      toast('已添加：' + title + (item.endDate ? '（连续 ' + (dayDiff(item.date, item.endDate) + 1) + ' 天）' : (item.annual ? '（每年重复）' : '')));
    }

    refs.add.addEventListener('click', submitAdd);
    refs.range.addEventListener('change', syncRangeForm);
    refs.date.addEventListener('change', syncRangeForm);
    ctx.listen(refs.title, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitAdd(); } });
    syncRangeForm();

    refs.quick.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-q]') : null;
      if (!btn) return;
      refs.title.value = btn.dataset.q;
      refs.title.focus();
    });

    function rangeInfo(item) {
      const today = dateKey();
      const start = deadlineOccurrence(item.date, item.annual);
      const end = item.endDate && !item.annual ? item.endDate : '';
      if (!end) {
        const diff = dayDiff(today, start);
        return { range: false, start, end: '', days: 1, phase: diff >= 0 ? 'upcoming' : 'past' };
      }
      const days = dayDiff(start, end) + 1;
      if (today < start) return { range: true, start, end, days, phase: 'upcoming' };
      if (today > end) return { range: true, start, end, days, phase: 'past' };
      return { range: true, start, end, days, phase: 'active', dayIndex: dayDiff(start, today) + 1 };
    }

    function render() {
      const data = ctx.data;
      const items = deadlinesOf(data).slice().sort((a, b) =>
        keyToTime(rangeInfo(a).start) - keyToTime(rangeInfo(b).start));

      clear(refs.list);

      if (!items.length) {
        refs.list.append(el('div', { class: 'empty' }, [
          el('span', { html: icon('calendar') }),
          el('strong', { text: '还没有记任何日期' }),
          el('span', { text: '把最近一个 deadline 写进来，它会一直显示在列表顶部' }),
        ]));
        refs.summary.textContent = '';
        return;
      }

      const upcoming = items.filter(x => rangeInfo(x).phase !== 'past');
      const passed = items.filter(x => rangeInfo(x).phase === 'past');

      if (upcoming.length) {
        refs.list.append(el('div', { class: 'group-label', text: '即将到来' }));
        for (const item of upcoming) refs.list.append(ddlRow(item));
      }
      if (passed.length) {
        refs.list.append(el('div', { class: 'group-label', text: '已经过去' }));
        for (const item of passed) refs.list.append(ddlRow(item));
      }

      const nearest = upcoming[0];
      if (nearest) {
        const info = rangeInfo(nearest);
        const label = info.phase === 'active'
          ? '进行中 · 第 ' + info.dayIndex + ' 天 / 共 ' + info.days + ' 天'
          : ddlState(info.start).label;
        refs.summary.textContent = '最近：' + nearest.title + '（' + label + '）';
      } else {
        refs.summary.textContent = '共 ' + items.length + ' 条记录';
      }
    }

    function ddlRow(item) {
      const info = rangeInfo(item);
      let st = ddlState(info.start);
      let tone = st.tone === 'red' ? ' is-urgent' : st.tone === 'amber' ? ' is-near' : st.tone === 'muted' ? ' is-past' : '';
      let numText = st.diff === 0 ? '今天' : st.diff > 0 ? String(st.diff) : '已过';
      let unitText = st.diff === 0 ? '' : st.diff > 0 ? '天' : String(Math.abs(st.diff)) + ' 天';

      if (info.phase === 'active') {
        tone = ' is-near is-range-active';
        numText = '第' + info.dayIndex + '天';
        unitText = '共 ' + info.days + ' 天';
      } else if (info.phase === 'past' && info.range) {
        tone = ' is-past';
        numText = '已结束';
        unitText = '共 ' + info.days + ' 天';
      }

      const endLabel = info.end && String(info.end).slice(0, 4) === String(info.start).slice(0, 4)
        ? fmtDay(keyToTime(info.end))
        : (info.end ? fmtDateLong(info.end) : '');
      const meta = (info.range
        ? fmtDateLong(info.start) + ' 至 ' + endLabel + ' · 共 ' + info.days + ' 天'
        : fmtDateLong(info.start)
          + (item.annual ? ' · 每年重复' + (item.date !== info.start ? '（原 ' + item.date + '）' : '') : ''))
        + (item.note ? ' · ' + item.note : '');

      return el('div', { class: 'ddl-row' + tone, dataset: { id: item.id } }, [
        el('div', { class: 'ddl-count' }, [
          el('strong', { class: 'num', text: numText }),
          unitText ? el('span', { text: unitText }) : null,
        ]),
        el('div', { class: 'ddl-main' }, [
          el('p', { class: 'ddl-title' }, [
            el('span', { class: 'ddl-title-text', text: item.title }),
            item.annual ? el('span', { class: 'ddl-annual-tag', text: '每年' }) : null,
            item.endDate ? el('span', { class: 'ddl-range-tag', text: '范围 ' + info.days + ' 天' }) : null,
          ]),
          el('p', { class: 'ddl-meta', text: meta, title: meta }),
        ]),
        el('div', { class: 'ddl-acts' }, [
          item.endDate ? null : el('button', { class: 'btn btn-ghost btn-xs', dataset: { act: 'annual' }, title: item.annual ? '改成只这一次' : '改成每年重复', text: item.annual ? '取消每年' : '每年' }),
          el('button', { class: 'btn-icon', dataset: { act: 'edit' }, title: '修改', html: icon('edit') }),
          el('button', { class: 'btn-icon', dataset: { act: 'del' }, title: '删除', html: icon('trash') }),
        ]),
      ]);
    }

    onClick(refs.list, '[data-act]', async (e, btn) => {
      const row = btn.closest('.ddl-row');
      if (!row) return;
      const id = row.dataset.id;
      const item = deadlinesOf(ctx.data).find(x => x.id === id);
      if (!item) return;

      if (btn.dataset.act === 'annual') {
        ctx.save('ddl:annual', (d) => {
          if (!Array.isArray(d.deadlines)) return;
          const x = d.deadlines.find(y => y.id === id);
          if (x) x.annual = !x.annual;
        });
        toast(item.annual ? '已改成只这一次' : '已改成每年重复');
        return;
      }

      if (btn.dataset.act === 'edit') {
        const name = await ctx.prompt({ title: '修改标题', value: item.title, okText: '保存' });
        if (!name) return;
        ctx.save('ddl:edit', (d) => {
          if (!Array.isArray(d.deadlines)) return;
          const x = d.deadlines.find(y => y.id === id);
          if (x) x.title = name.slice(0, 120);
        });
        return;
      }

      if (btn.dataset.act === 'del') {
        const ok = await ctx.confirm({
          title: '删除这条倒数日',
          body: '「' + item.title + '」将被移除。',
          okText: '删除',
          danger: true,
        });
        if (!ok) return;
        ctx.save('ddl:del', (d) => { d.deadlines = deadlinesOf(d).filter(x => x.id !== id); });
      }
    });

    ctx.on('data', render);
    render();
  },
};
