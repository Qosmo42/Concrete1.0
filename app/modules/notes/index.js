// 便签模块：随手记一句，可置顶、可搜索、可改可删。
// 只做「快速记下来 + 找得到」；正文支持轻量 Markdown，但不引入分类 / 标签，避免变成第二个笔记软件。
import { el, clear, toast, onClick } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { uid } from '../../core/model.js';
import { renderMarkdown, stripMarkdown, createMarkdownToolbar, handleMarkdownEnter } from '../../core/markdown.js';

function fmtWhen(ts) {
  const d = new Date(ts || Date.now());
  const now = new Date();
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return '今天 ' + hm;
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
}

export default {
  id: 'notes',
  title: '便签',
  icon: 'note',
  order: 6,
  canDisable: true,
  desc: '随手记，可置顶与搜索',
  styles: ['./modules/notes/view.css'],

  mount(root, ctx) {
    let query = '';
    let onlyPinned = !!ctx.ui.get('notesOnlyPinned', false);
    let miniOpen = false;

    root.append(el('div', { class: 'page notes-page' }, [
      el('header', { class: 'page-head notes-head' }, [
        el('div', { class: 'notes-head-main' }, [
          el('h1', { text: '便签' }),
          el('p', { text: '阅读时记下的疑问、做项目时的参数、突然想到的一句话，先放这里。' }),
        ]),
        el('button', {
          class: 'btn btn-ghost btn-sm notes-mini-btn',
          'data-ref': 'mini',
          title: '打开悬浮便签小窗',
        }, [
          el('span', { html: icon('note') }),
          el('span', { 'data-ref': 'miniLabel', text: '打开悬浮小窗' }),
        ]),
      ]),
      el('div', { class: 'card card-pad note-add-card' }, [
        el('textarea', {
          class: 'input note-input',
          rows: '3',
          maxlength: '2000',
          placeholder: '写一句要记住的事，Ctrl + Enter 直接存',
          'data-ref': 'input',
        }),
        el('div', { class: 'note-add-foot' }, [
          el('span', { class: 'note-hint', 'data-ref': 'hint', text: '最多 2000 字，只保存在本机' }),
          el('button', { class: 'btn btn-primary', 'data-ref': 'add' }, [
            el('span', { html: icon('plus') }),
            el('span', { text: '存下来' }),
          ]),
        ]),
      ]),
      el('div', { class: 'notes-grid' }, [
      el('div', { class: 'card note-list-card' }, [
        el('div', { class: 'card-head note-list-head' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('note') }), el('span', { text: '全部便签' })]),
          el('div', { class: 'note-tools' }, [
            el('div', { class: 'seg note-filter', 'data-ref': 'filter' }, [
              el('button', { class: 'is-active', dataset: { f: 'all' }, text: '全部' }),
              el('button', { dataset: { f: 'pinned' }, text: '置顶' }),
            ]),
            el('input', { class: 'input note-search', placeholder: '搜索便签…', maxlength: '40', 'data-ref': 'search' }),
          ]),
          el('span', { class: 'card-sub', 'data-ref': 'summary', text: '' }),
        ]),
        el('div', { class: 'note-list', 'data-ref': 'list' }),
      ]),
      el('aside', { class: 'notes-side' }, [
        el('div', { class: 'card card-pad note-stat-card' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('note') }), el('span', { text: '便签概览' })]),
          el('div', { class: 'note-kpis' }, [
            el('div', { class: 'note-kpi' }, [el('strong', { 'data-ref': 'kpiTotal', text: '0' }), el('span', { text: '全部' })]),
            el('div', { class: 'note-kpi' }, [el('strong', { 'data-ref': 'kpiPinned', text: '0' }), el('span', { text: '置顶' })]),
            el('div', { class: 'note-kpi' }, [el('strong', { 'data-ref': 'kpiWeek', text: '0' }), el('span', { text: '近 7 天' })]),
          ]),
        ]),
        el('div', { class: 'card card-pad note-help-card' }, [
          el('h3', { class: 'card-title' }, [el('span', { html: icon('info') }), el('span', { text: '怎么用更顺手' })]),
          el('ul', { class: 'note-help' }, [
            el('li', { text: '支持 Markdown：工具栏可加粗、高亮、标题、对齐、插图和表情' }),
            el('li', { text: '序号回车会自动续号；空序号再回车就退出列表' }),
            el('li', { text: 'Ctrl + Enter 直接存，不用离开键盘' }),
            el('li', { text: '读完一段顺手记一句，比事后回忆可靠' }),
            el('li', { text: '重要的点一下图钉，会排在最前面' }),
            el('li', { text: '便签只在本机，不进统计，也不上传' }),
            el('li', { text: '右上角可随时开关悬浮小窗；默认不会每次启动都弹出' }),
          ]),
        ]),
      ]),
    ])]));

    const refs = {
      input: root.querySelector('[data-ref="input"]'),
      add: root.querySelector('[data-ref="add"]'),
      hint: root.querySelector('[data-ref="hint"]'),
      filter: root.querySelector('[data-ref="filter"]'),
      search: root.querySelector('[data-ref="search"]'),
      summary: root.querySelector('[data-ref="summary"]'),
      list: root.querySelector('[data-ref="list"]'),
      kpiTotal: root.querySelector('[data-ref="kpiTotal"]'),
      kpiPinned: root.querySelector('[data-ref="kpiPinned"]'),
      kpiWeek: root.querySelector('[data-ref="kpiWeek"]'),
      mini: root.querySelector('[data-ref="mini"]'),
      miniLabel: root.querySelector('[data-ref="miniLabel"]'),
    };

    const markdownToolbar = createMarkdownToolbar(refs.input, { onError: (msg) => toast(msg) });
    refs.input.parentNode.insertBefore(markdownToolbar, refs.input);

    function updateHint() {
      const n = refs.input.value.length;
      refs.hint.textContent = n ? n + ' / 2000 字' : '最多 2000 字，只保存在本机';
    }

    function submitAdd() {
      const text = refs.input.value.replace(/\r\n/g, '\n').trim();
      if (!text) { refs.input.focus(); toast('先写点什么'); return; }
      const now = Date.now();
      const note = { id: uid('n'), text: text.slice(0, 2000), pinned: false, createdAt: now, updatedAt: now };
      ctx.save('note:add', (d) => { d.notes.unshift(note); });
      refs.input.value = '';
      updateHint();
      refs.input.focus();
      toast('已存下来');
    }

    refs.add.addEventListener('click', submitAdd);
    ctx.listen(refs.input, 'input', updateHint);
    ctx.listen(refs.input, 'keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submitAdd(); return; }
      handleMarkdownEnter(e, refs.input);
    });
    ctx.listen(refs.search, 'input', () => { query = refs.search.value.trim(); render(); });

    refs.filter.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('button[data-f]') : null;
      if (!btn) return;
      onlyPinned = btn.dataset.f === 'pinned';
      ctx.ui.set({ notesOnlyPinned: onlyPinned });
      for (const b of refs.filter.children) b.classList.toggle('is-active', b.dataset.f === btn.dataset.f);
      render();
    });

    function visibleNotes(data) {
      let notes = (data.notes || []).slice();
      if (onlyPinned) notes = notes.filter(n => n.pinned);
      if (query) {
        const q = query.toLowerCase();
        notes = notes.filter(n => stripMarkdown(n.text).toLowerCase().includes(q));
      }
      notes.sort((a, b) => (b.pinned - a.pinned) || (b.updatedAt - a.updatedAt));
      return notes;
    }

    function render() {
      const data = ctx.data;
      const all = data.notes || [];
      const notes = visibleNotes(data);
      clear(refs.list);

      refs.summary.textContent = all.length
        ? '共 ' + all.length + ' 条' + (onlyPinned ? ' · 置顶 ' + all.filter(n => n.pinned).length + ' 条' : '')
        : '';
      refs.kpiTotal.textContent = String(all.length);
      refs.kpiPinned.textContent = String(all.filter(n => n.pinned).length);
      const weekAgo = Date.now() - 7 * 86400000;
      refs.kpiWeek.textContent = String(all.filter(n => n.updatedAt >= weekAgo).length);

      if (!notes.length) {
        refs.list.append(el('div', { class: 'empty' }, [
          el('span', { html: icon('note') }),
          el('strong', { text: all.length ? '没有匹配的便签' : '还没有便签' }),
          el('span', { text: all.length ? '换个关键词，或切回「全部」' : '在上面写第一句，Ctrl + Enter 就能存下来' }),
        ]));
        return;
      }

      for (const note of notes) refs.list.append(noteCard(note));
    }

    function noteCard(note) {
      const body = el('div', { class: 'note-text', html: renderMarkdown(note.text) });
      const card = el('article', { class: 'note-card' + (note.pinned ? ' is-pinned' : ''), dataset: { id: note.id } }, [
        el('div', { class: 'note-card-head' }, [
          el('span', { class: 'note-when', text: fmtWhen(note.updatedAt), title: new Date(note.updatedAt).toLocaleString() }),
          el('div', { class: 'note-acts' }, [
            el('button', {
              class: 'btn-icon note-pin' + (note.pinned ? ' is-on' : ''),
              title: note.pinned ? '取消置顶' : '置顶',
              html: icon('pin'),
              dataset: { act: 'pin' },
            }),
            el('button', { class: 'btn-icon', title: '编辑', html: icon('edit'), dataset: { act: 'edit' } }),
            el('button', { class: 'btn-icon', title: '删除', html: icon('trash'), dataset: { act: 'del' } }),
          ]),
        ]),
        body,
      ]);
      return card;
    }

    onClick(refs.list, '[data-act]', async (e, btn) => {
      const card = btn.closest('.note-card');
      if (!card) return;
      const id = card.dataset.id;
      const note = (ctx.data.notes || []).find(n => n.id === id);
      if (!note) return;

      if (btn.dataset.act === 'pin') {
        ctx.save('note:pin', (d) => {
          const n = d.notes.find(x => x.id === id);
          if (!n) return;
          n.pinned = !n.pinned;
          n.updatedAt = Date.now();
        });
        return;
      }

      if (btn.dataset.act === 'edit') {
        const text = await ctx.prompt({
          title: '编辑便签',
          value: note.text,
          okText: '保存',
          multiline: true,
          markdown: true,
        });
        if (text === null || text === undefined) return;
        const next = String(text).replace(/\r\n/g, '\n').trim().slice(0, 2000);
        if (!next) { toast('内容不能为空，想删就用删除'); return; }
        ctx.save('note:edit', (d) => {
          const n = d.notes.find(x => x.id === id);
          if (!n) return;
          n.text = next;
          n.updatedAt = Date.now();
        });
        return;
      }

      if (btn.dataset.act === 'del') {
        const ok = await ctx.confirm({
          title: '删除这条便签',
          body: '删除后无法撤销。',
          okText: '删除',
          danger: true,
        });
        if (!ok) return;
        ctx.save('note:del', (d) => { d.notes = d.notes.filter(x => x.id !== id); });
        toast('已删除');
      }
    });

    ctx.on('data', (reason) => {
      if (reason === 'note:add' || reason === 'note:edit' || reason === 'note:del' || reason === 'note:pin') render();
    });

    function applyMini(open) {
      miniOpen = !!open;
      if (refs.miniLabel) refs.miniLabel.textContent = miniOpen ? '关闭悬浮小窗' : '打开悬浮小窗';
      if (refs.mini) {
        refs.mini.classList.toggle('is-on', miniOpen);
        refs.mini.title = miniOpen ? '关闭悬浮便签小窗' : '打开悬浮便签小窗';
      }
    }

    async function refreshMini() {
      if (!window.ff || typeof window.ff.notesMiniStatus !== 'function') {
        if (refs.mini) refs.mini.hidden = true;
        return;
      }
      try {
        const r = await window.ff.notesMiniStatus();
        if (r && r.ok) applyMini(r.open);
      } catch (e) {
        if (refs.mini) refs.mini.hidden = true;
      }
    }

    if (refs.mini) {
      refs.mini.addEventListener('click', async () => {
        if (!window.ff || typeof window.ff.setNotesMini !== 'function') {
          toast('浏览器模式不支持桌面小窗');
          return;
        }
        refs.mini.disabled = true;
        try {
          const r = await window.ff.setNotesMini(!miniOpen);
          if (r && r.ok) {
            applyMini(r.open);
            toast(r.open ? '悬浮小窗已打开' : '悬浮小窗已关闭');
          } else {
            toast('悬浮小窗打开失败');
          }
        } catch (e) {
          toast('悬浮小窗打开失败');
        } finally {
          refs.mini.disabled = false;
        }
      });
    }

    let offMiniState = null;
    if (window.ff && typeof window.ff.onNotesMiniState === 'function') {
      offMiniState = window.ff.onNotesMiniState((open) => applyMini(open));
    }

    updateHint();
    render();
    refreshMini();
    return () => {
      if (typeof offMiniState === 'function') {
        try { offMiniState(); } catch (e) { /* 忽略 */ }
        offMiniState = null;
      }
    };
  },
};
