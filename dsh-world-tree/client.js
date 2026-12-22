/**
 * World Tree · 私有知识库 — 客户端半部（设置页）。
 *
 * settings.section 里一页：
 *   - 看：库下拉 → 条目列表（标题 / 路径 / 标签）→ 右侧看正文
 *   - 改：改字段与正文 → 保存（mtime 冲突会提示）
 *   - 筛选：本地子串过滤 + 只看已屏蔽
 *   - 屏蔽：blocked 开关 —— 写进 front-matter，kb_search 永远搜不到
 */
window.__ModuleLoader__.load({
  id: 'dsh-world-tree',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const DICTS = {
      zh: {
        'title': '私有知识库',
        'lead': 'World Tree —— 给模型的私有搜索引擎。真值是 ~/.dsh/knowledge 下的 .md 文件；这里可以看、改、筛选、屏蔽。',
        'kb': '库',
        'filter': '筛选：标题 / 路径 / 标签',
        'onlyBlocked': '只看已屏蔽',
        'cat.label': '类目',
        'cat.all': '全部',
        'newKb': '新建库',
        'newDoc': '新建条目',
        'reindex': '重建索引',
        'empty': '这个库里还没有条目。',
        'pick': '从左边选一条。',
        'loading': '加载中…',
        'save': '保存',
        'saved': '已保存',
        'block': '屏蔽',
        'unblock': '取消屏蔽',
        'remove': '删除',
        'blockedBadge': '已屏蔽',
        'blockedHint': '已屏蔽：kb_search 搜不到它，设置页仍然可见。',
        'hintTitle': '名字写你以后会搜的那个说法。',
        'hintSummary': '一句话说清：它是什么，为什么值得记。',
        'hintAliases': '简称、外号、别称、错别字，都会参与检索。',
        'hintTags': '分类用词，可多个；筛选时按这里找。',
        'hintBody': '写它是什么、为什么值得记；末尾带一句出处。',
        'tipTwo': '小提示：改完点「重建索引」，再用 kb_search 验一下。',
        'titleField': '标题',
        'summaryField': '摘要（一句话）',
        'aliasesField': '别名 / 同义词（逗号分隔）',
        'summaryShort': '摘要',
        'aliasesShort': '别名',
        'tagsShort': '标签',
        'tagsField': '标签（逗号分隔）',
        'bodyField': '介绍',
        'conflict': '文件在别处被改过了 —— 重新打开它再保存一次。',
        'noteIndexed': '已重建索引',
        'pickHint': '在左侧列表选一条，或点「新建条目」。点空白处可以关掉当前条目。',
        'close': '关闭',
        'closeHint': '关闭这个条目（点空白处或按 Esc 也可以）',
        'updated': '更新于',
        'charCount': '{n} 字',
        'dialog.newDocTitle': '新建条目',
        'dialog.newKbTitle': '新建库',
        'dialog.deleteTitle': '删除条目',
        'dialog.path': '相对路径（例如 人物/新人物.md）',
        'dialog.title': '标题（可留空）',
        'dialog.name': '库名',
        'dialog.desc': '一句话说明（可留空）',
        'dialog.create': '创建',
        'dialog.cancel': '取消',
        'dialog.delete': '删除',
        'dialog.confirmDelete': '确定删除「{t}」吗？删除后不可恢复。',
        'dialog.pathRequired': '要填一个相对路径，例如 人物/新人物.md。',
        'dialog.exists': '这个路径已经有条目了。',
        'dialog.nameRequired': '要填一个库名。',
        'selectAll': '全选',
        'deleteSelected': '删除所选',
        'selectMode': '批量选择',
        'selectDone': '退出',
        'selectedCount': '已选 {n}',
        'listCount': '{n} 条',
        'dialog.deleteManyTitle': '删除所选条目',
        'dialog.confirmDeleteMany': '确定删除选中的 {n} 条吗？删除后不可恢复。',

        'newSource': '新建原文',
        'kind.all': '全部',
        'kind.entry': '条目',
        'kind.source': '原文',
        'kindLabel': '类型',
        'edit': '编辑',
        'readMode': '阅读',
        'sourceField': '出处',
        'hintSource': '出处 / 来源：从哪来的。别把原文整段搬进来。',
        'userNoteField': '用户备注',
        'aiNoteField': 'AI 备注',
        'hintUserNote': '用户对这段原文的说明或要求。',
        'hintAiNote': '给后来读的人留一句提示。',
        'sourceBodyField': '原文',
        'dialog.newSourceTitle': '新建原文',
        'dialog.renameKbTitle': '重命名库',
        'dialog.deleteKbTitle': '删除库',
        'dialog.confirmDeleteKb': '删除库「{t}」？库里的文件、旧版和索引会一并删除，不可恢复。',
        'dialog.deleteKbLast': '这是最后一个库，不能删。',
        'renameKb': '重命名库',
        'deleteKb': '删除库',
        'deleteKbNote': '彻底删除，不可恢复。',
        'sourceBadge': '原文',

        'dock.button': '知识库',
        'dock.title': '私有知识库 · 本对话',
        'dock.enable': '本对话引用知识库',
        'dock.enableHint': '开着：遇到设定、专有名词、私有资料，模型会先去查一查；关着：不主动查。',
        'dock.pending': '下一次回答先搜一下知识库',
        'dock.pendingHint': '只对这一轮生效，发完这一条自动恢复。',
        'dock.pendingCancel': '撤回',
        'dock.pendingOn': '已设置：下一次回答会先搜索知识库。',
        'dock.citations': '这条对话引用的资料',
        'dock.citeNone': '还没有引用任何资料。',
        'dock.remove': '移除',
        'dock.addTitle': '引用条目或整个库',
        'dock.addHint': '引用后随每次回答一起给模型。不限字数；已屏蔽的也能引用。',
        'dock.search': '搜条目…',
        'dock.citeDoc': '引用',
        'dock.citeKb': '引用整个库',
        'dock.cited': '已引用',
        'dock.close': '关闭',
        'dock.blocked': '已屏蔽',
        'dock.empty': '没有条目。',
        'dock.kbAll': '整库',
        'dock.toggleHint': '点击开关这条对话的知识库',
        'dock.manageHint': '引用资料 / 下一次回答先搜',
        'dock.manage': '管理',
        'errLoad': '加载失败',
        'count': '{n} 条 · {c} 张卡片 · 已屏蔽 {b}',
      },
      en: {
        'title': 'Private Knowledge Base',
        'lead': 'World Tree — a private search engine for the model. Truth is plain .md files under ~/.dsh/knowledge; view, edit, filter and block here.',
        'kb': 'Library',
        'filter': 'Filter: title / path / tags',
        'onlyBlocked': 'Blocked only',
        'cat.label': 'Category',
        'cat.all': 'All',
        'newKb': 'New library',
        'newDoc': 'New entry',
        'reindex': 'Rebuild index',
        'empty': 'This library has no entries yet.',
        'pick': 'Pick an entry on the left.',
        'loading': 'Loading…',
        'save': 'Save',
        'saved': 'Saved',
        'block': 'Block',
        'unblock': 'Unblock',
        'remove': 'Delete',
        'blockedBadge': 'blocked',
        'blockedHint': 'Blocked: kb_search will never return it; still visible here.',
        'hintTitle': 'Use the wording you would search for later.',
        'hintSummary': 'One line: what it is, and why it is worth remembering.',
        'hintAliases': 'Short forms, nicknames and alternate spellings all search.',
        'hintTags': 'Category words; any number. Useful when filtering.',
        'hintBody': 'What it is and why it matters; end with where it came from.',
        'tipTwo': 'Tip: rebuild the index, then verify with kb_search.',
        'titleField': 'Title',
        'summaryField': 'Summary (one line)',
        'aliasesField': 'Aliases (comma separated)',
        'summaryShort': 'Summary',
        'aliasesShort': 'Aliases',
        'tagsShort': 'Tags',
        'tagsField': 'Tags (comma separated)',
        'bodyField': 'Introduction',
        'conflict': 'The file changed elsewhere — reopen it and save again.',
        'noteIndexed': 'Index rebuilt',
        'pickHint': 'Pick an entry on the left, or click "New entry". Click blank space to close it.',
        'close': 'Close',
        'closeHint': 'Close this entry (or click blank space / press Esc)',
        'updated': 'Updated',
        'charCount': '{n} chars',
        'dialog.newDocTitle': 'New entry',
        'dialog.newKbTitle': 'New library',
        'dialog.deleteTitle': 'Delete entry',
        'dialog.path': 'Relative path (e.g. character/new.md)',
        'dialog.title': 'Title (optional)',
        'dialog.name': 'Library name',
        'dialog.desc': 'One-line description (optional)',
        'dialog.create': 'Create',
        'dialog.cancel': 'Cancel',
        'dialog.delete': 'Delete',
        'dialog.confirmDelete': 'Delete "{t}"? This cannot be undone.',
        'dialog.pathRequired': 'A relative path is required, e.g. character/new.md.',
        'dialog.exists': 'An entry already exists at that path.',
        'dialog.nameRequired': 'A library name is required.',
        'selectAll': 'Select all',
        'deleteSelected': 'Delete selected',
        'selectMode': 'Select',
        'selectDone': 'Done',
        'selectedCount': '{n} selected',
        'listCount': '{n} items',
        'dialog.deleteManyTitle': 'Delete selected entries',
        'dialog.confirmDeleteMany': 'Delete the {n} selected entries? This cannot be undone.',

        'newSource': 'New source text',
        'kind.all': 'All',
        'kind.entry': 'Entry',
        'kind.source': 'Source',
        'kindLabel': 'Kind',
        'edit': 'Edit',
        'readMode': 'Read',
        'sourceField': 'Source',
        'hintSource': 'Where this came from. Do not paste the whole original text here.',
        'userNoteField': 'User note',
        'aiNoteField': 'AI note',
        'hintUserNote': 'What the user said about this source text.',
        'hintAiNote': 'A note from you for whoever reads this later.',
        'sourceBodyField': 'Original text',
        'dialog.newSourceTitle': 'New source text',
        'dialog.renameKbTitle': 'Rename library',
        'dialog.deleteKbTitle': 'Delete library',
        'dialog.confirmDeleteKb': 'Delete library "{t}"? Its files, history and index will be deleted permanently.',
        'dialog.deleteKbLast': 'The last library cannot be deleted.',
        'renameKb': 'Rename',
        'deleteKb': 'Delete library',
        'deleteKbNote': 'Permanent. Cannot be undone.',
        'sourceBadge': 'source',

        'dock.button': 'Knowledge',
        'dock.title': 'Private Knowledge Base · this chat',
        'dock.enable': 'Use the knowledge base in this chat',
        'dock.enableHint': 'On: for settings, terms and private facts the model checks the knowledge base first. Off: it does not.',
        'dock.pending': 'Search the knowledge base on the next answer',
        'dock.pendingHint': 'One-shot: applies to the next answer only.',
        'dock.pendingCancel': 'Undo',
        'dock.pendingOn': 'Set: the next answer will search the knowledge base first.',
        'dock.citations': 'Cited sources',
        'dock.citeNone': 'Nothing cited yet.',
        'dock.remove': 'Remove',
        'dock.addTitle': 'Cite an entry or a whole library',
        'dock.addHint': 'Cited text goes to the model with every answer. No length limit; blocked entries allowed.',
        'dock.search': 'Search entries…',
        'dock.citeDoc': 'Cite',
        'dock.citeKb': 'Cite whole library',
        'dock.cited': 'Cited',
        'dock.close': 'Close',
        'dock.blocked': 'blocked',
        'dock.empty': 'No entries.',
        'dock.kbAll': 'Library',
        'dock.toggleHint': 'Turn the knowledge base on or off for this chat',
        'dock.manageHint': 'Citations / search on the next answer',
        'dock.manage': 'Manage',
        'errLoad': 'Failed to load',
        'count': '{n} entries · {c} cards · {b} blocked',
      },
    }

    let localeRef = null
    function tr(key, params) {
      let id = 'zh'
      try {
        if (localeRef !== null && typeof localeRef.getLocale === 'function') {
          const snap = localeRef.getLocale()
          if (snap !== undefined && snap !== null && snap.active === 'en') id = 'en'
        }
      }
      catch { /* zh */ }
      const dict = DICTS[id] ?? DICTS.zh
      let text = dict[key]
      if (typeof text !== 'string') text = DICTS.zh[key]
      if (typeof text !== 'string') text = key
      if (params !== undefined && params !== null) {
        text = text.replace(/\{(\w+)\}/g, (_all, name) => (params[name] === undefined || params[name] === null ? '' : String(params[name])))
      }
      return text
    }

    const CSS = `
.wt-section { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 860px; padding-bottom: 40px; }
.wt-head { display: flex; flex-direction: column; gap: 7px; }
.wt-h2 { font-size: 15px; font-weight: 600; margin: 0; line-height: 1.4; }
.wt-lead { font-size: 12.5px; line-height: 1.7; margin: 0; color: var(--dsw-alias-label-secondary); max-width: 720px; }
.wt-toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.wt-toolbar-actions { margin-top: -6px; }
.wt-count { font-size: 11.5px; margin: 0; color: var(--dsw-alias-label-secondary); }
.wt-count-inline { margin-left: auto; white-space: nowrap; }
.wt-catrow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: -2px; }
.wt-cat-label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); margin-right: 2px; }
.wt-cat-chip { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px;
  background: transparent; color: var(--dsw-alias-label-secondary); font-size: 11.5px; padding: 2px 9px;
  cursor: pointer; font-family: inherit; }
.wt-cat-chip:hover { color: var(--dsw-alias-label-primary); }
.wt-cat-chip[data-active="true"] { border-color: var(--dsw-specific-accent, #4d6bfe); color: var(--dsw-specific-accent, #4d6bfe);
  background: color-mix(in srgb, var(--dsw-specific-accent, #4d6bfe) 10%, transparent); }
.wt-cat-n { font-size: 10px; opacity: .6; }
.wt-cite-row > .wt-btn:last-child { margin-left: auto; }
.wt-input, .wt-textarea {
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08)); color: var(--dsw-alias-label-primary);
  font-size: 12.5px; outline: none; padding: 0 10px; min-width: 0;
}
.wt-input { height: 30px; }
.wt-textarea { width: 100%; min-height: 300px; padding: 10px 12px; resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; line-height: 1.65; box-sizing: border-box; font-size: 12.5px; }
.wt-note-area { min-height: 60px; padding: 8px 10px; font-family: inherit; line-height: 1.6; }
.wt-input:focus, .wt-textarea:focus { border-color: var(--dsw-specific-accent, #4d6bfe); }

/* 库选择：自绘下拉，文字居中（原生 select 的选项在 Windows 上没法居中） */
.wt-picker { position: relative; display: inline-block; flex: 0 0 auto; }
.wt-picker-btn {
  position: relative; height: 30px; min-width: 132px; padding: 0 26px 0 12px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08)); color: var(--dsw-alias-label-primary);
  font-size: 12.5px; cursor: pointer; text-align: center; white-space: nowrap;
}
.wt-picker-btn:hover { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay); }
.wt-picker-caret { position: absolute; right: 9px; top: 50%; transform: translateY(-50%);
  font-size: 10px; line-height: 1; opacity: .55; pointer-events: none; }
.wt-picker-menu {
  position: absolute; top: calc(100% + 4px); left: 0; z-index: 40; min-width: 100%;
  padding: 4px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08)); box-shadow: 0 12px 32px rgb(0 0 0 / .28);
  display: flex; flex-direction: column; gap: 2px;
}
.wt-picker-option {
  height: 28px; padding: 0 12px; border: 0; border-radius: 6px; cursor: pointer;
  background: transparent; color: var(--dsw-alias-label-primary);
  font-size: 12.5px; text-align: center; white-space: nowrap;
}
.wt-picker-option:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.wt-picker-option[data-active="true"] { background: color-mix(in srgb, var(--dsw-specific-accent, #4d6bfe) 22%, transparent); }

.wt-btn {
  height: 30px; padding: 0 12px; border-radius: 8px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  font-size: 12.5px; white-space: nowrap;
}
.wt-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-overlay); }
.wt-btn[data-primary="true"] {
  border-color: transparent;
  background: var(--dsw-specific-accent, #4d6bfe);
  color: #fff;
  font-weight: 500;
}
.wt-btn[data-primary="true"]:hover:not(:disabled) { background: var(--dsw-specific-accent, #4d6bfe); filter: brightness(1.08); }
.wt-btn[data-danger="true"] { color: var(--dsw-alias-state-error-primary); }
.wt-btn:disabled { opacity: .45; cursor: default; }
.wt-btn-sm { height: 24px; padding: 0 9px; font-size: 11.5px; }
.wt-main { display: flex; gap: 16px; align-items: flex-start; }
/* ── 条目列（左栏）：可读性优先 ── */
.wt-list { flex: 0 0 236px; max-height: 640px; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2); padding: 6px; display: flex; flex-direction: column; gap: 1px;
  box-sizing: border-box; scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-border-l2) transparent; }
.wt-item { display: flex; flex-direction: column; gap: 3px; align-items: stretch; text-align: left;
  padding: 9px 12px; border-radius: 8px; border: 0; background: transparent; cursor: pointer;
  color: var(--dsw-alias-label-primary); width: 100%; box-sizing: border-box;
  transition: background .12s ease, box-shadow .12s ease; }
.wt-item:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, transparent); }
.wt-item[data-active="true"] {
  background: color-mix(in srgb, var(--dsw-specific-accent, #4d6bfe) 14%, transparent);
  box-shadow: inset 2px 0 0 var(--dsw-specific-accent, #4d6bfe);
}
.wt-item:focus-visible { outline: 1px solid var(--dsw-specific-accent, #4d6bfe); outline-offset: -1px; }
.wt-item[data-blocked="true"] .wt-item-title { opacity: .5; text-decoration: line-through; }
.wt-item-head { display: flex; align-items: center; gap: 6px; min-width: 0; width: 100%; }
.wt-item-title { flex: 1 1 auto; min-width: 0; font-size: 13.5px; font-weight: 500; line-height: 1.45;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wt-item[data-active="true"] .wt-item-title { font-weight: 600; }
.wt-item-path { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary); opacity: .85;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wt-kind { flex: 0 0 auto; font-size: 10px; line-height: 16px; padding: 0 5px; border-radius: 4px;
  border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.wt-kind-blocked { color: var(--dsw-alias-state-error-primary);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent); }
.wt-editor { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 12px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2); padding: 16px 18px; }
.wt-doc-head { display: flex; flex-direction: column; gap: 3px; padding-bottom: 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.wt-doc-path { font-size: 11.5px; color: var(--dsw-alias-label-secondary); word-break: break-all; }
.wt-doc-meta { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.wt-field { display: flex; flex-direction: column; gap: 4px; flex: 0 0 auto; min-width: 0; }
.wt-row > .wt-field { flex: 1 1 180px; }
.wt-flabel { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.wt-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.wt-grow { flex: 1 1 auto; min-width: 0; }
.wt-actions { display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
.wt-dialog { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px;
  border: 1px solid var(--dsw-alias-brand-primary); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
.wt-dialog-title { font-size: 12.5px; font-weight: 600; margin: 0; }
.wt-empty-editor { display: flex; flex-direction: column; gap: 6px; padding: 8px 2px; }
.wt-empty-big { font-size: 12.5px; margin: 0; }
.wt-note { font-size: 11.5px; line-height: 1.6; margin: 0; color: var(--dsw-alias-label-secondary); }
.wt-ok { color: var(--dsw-alias-state-success-primary); }
.wt-err { color: var(--dsw-alias-state-error-primary); }
.wt-empty { font-size: 12px; color: var(--dsw-alias-label-secondary); padding: 16px; margin: 0; }

/* 结构补丁：文档头改成一行（左边路径/时间，右边关闭按钮） */
.wt-doc-head { flex-direction: row; align-items: flex-start; justify-content: space-between; gap: 10px; }
.wt-doc-info { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.wt-hint { font-size: 11px; line-height: 1.55; margin: 0; color: var(--dsw-alias-label-secondary); opacity: .72;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wt-tip { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* v2：类型筛选 / 阅读视图 / 原文备注 */
.wt-tabs { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; }
.wt-tab { height: 26px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; cursor: pointer; }
.wt-tab:hover { color: var(--dsw-alias-label-primary); }
.wt-tab[data-active="true"] { background: color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent); color: var(--dsw-alias-label-primary); }
.wt-read { display: flex; flex-direction: column; gap: 12px; }
.wt-read-meta { display: flex; flex-direction: column; gap: 6px; }
.wt-read-metarow { display: flex; align-items: flex-start; gap: 8px; }
.wt-read-metalabel { flex: 0 0 auto; min-width: 30px; font-size: 11px; line-height: 22px; color: var(--dsw-alias-label-secondary); }
.wt-read-summarytext { font-size: 13px; line-height: 1.7; color: var(--dsw-alias-label-primary); }
.wt-read-sec { border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 12px; }
.wt-read-h { display: flex; align-items: baseline; gap: 8px; margin: 0 0 8px;
  font-size: 11.5px; font-weight: 600; letter-spacing: .04em; color: var(--dsw-alias-label-secondary); }
.wt-read-count { font-weight: 400; letter-spacing: 0; opacity: .75; }
/* 阅读框：像会话剧本的 textarea 一样——有框、有底、往下滚，右下角可以拉着变高 */
.wt-read-box { border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-3, rgba(128,128,128,.08));
  padding: 10px 12px; max-height: 176px; min-height: 80px; overflow-y: auto;
  resize: vertical; box-sizing: border-box; }
.wt-read-box .wt-prose { font-size: 13.5px; line-height: 1.85; }
.wt-read-box .wt-source-prose { font-size: 14px; line-height: 1.95; }
.wt-read-box .wt-prose > :first-child { margin-top: 0; }
.wt-read-box .wt-prose > :last-child { margin-bottom: 0; }
.wt-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.wt-chip { font-size: 11px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.wt-chip-tag { background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); }
.wt-prose { font-size: 14px; line-height: 1.95; color: var(--dsw-alias-label-primary); word-break: break-word; }
.wt-source-prose { font-size: 14.5px; line-height: 2.05; max-width: 46em; }
.wt-prose p { margin: 0 0 .9em; }
.wt-prose .wt-h3, .wt-prose .wt-h4, .wt-prose .wt-h5, .wt-prose .wt-h6 { margin: 1.2em 0 .5em; font-weight: 600; line-height: 1.4; }
.wt-prose .wt-h3 { font-size: 16.5px; }
.wt-prose .wt-h4 { font-size: 15px; }
.wt-prose .wt-h5, .wt-prose .wt-h6 { font-size: 14px; }
.wt-prose ul, .wt-prose ol { margin: 0 0 .9em; padding-left: 1.4em; }
.wt-prose li { margin: .25em 0; }
.wt-prose blockquote { margin: 0 0 .9em; padding: 2px 0 2px 12px; border-left: 3px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.wt-prose code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; padding: 1px 4px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.wt-notes { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, transparent); }
.wt-notes b { font-weight: 600; }
.wt-src-line { margin: 0; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }

/* v5：选择模式 + 对话级弹层（与设置页同一套 surface） */
.wt-listbar, .wt-listhead { display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  padding: 2px 6px 8px; margin-bottom: 2px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  position: sticky; top: -6px; background: var(--dsw-alias-bg-layer-2); z-index: 1; }
.wt-listbar-count { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.wt-checkall { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px;
  color: var(--dsw-alias-label-secondary); cursor: pointer; }
.wt-checkall-n { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.wt-item-row { display: flex; align-items: flex-start; gap: 2px; }
.wt-item-check { flex: 0 0 auto; margin: 14px 0 0 4px; accent-color: var(--dsw-specific-accent, #4d6bfe); cursor: pointer; }
.wt-item-row .wt-item { flex: 1 1 auto; min-width: 0; width: auto; }

/* 输入框旁的入口：点「知识库 · 开/关」直接开关；旁边的「管理」开引用弹层 */
.wt-dock { display: inline-flex; align-items: center; gap: 2px; }
.wt-dock-btn { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 7px;
  border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary);
  font-size: 12px; cursor: pointer; }
.wt-dock-btn:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); color: var(--dsw-alias-label-primary); }
.wt-dock-btn:disabled { opacity: .5; }
.wt-dock-ico { display: inline-flex; }
.wt-dock-btn[data-on="true"] .wt-dock-ico { color: var(--dsw-specific-accent, #4d6bfe); }
.wt-dock-more { height: 26px; padding: 0 6px; border: 0; border-radius: 8px; background: transparent;
  color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 11.5px; font-family: inherit; white-space: nowrap; }
.wt-dock-more:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); color: var(--dsw-alias-label-primary); }

.wt-modal-scrim { position: fixed; inset: 0; z-index: 2000; background: rgb(0 0 0 / .55);
  display: grid; place-items: center; padding: 24px; }
.wt-modal { width: 580px; max-width: min(580px, 100%); max-height: min(84vh, 780px); overflow-y: auto; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 14px; padding: 18px 20px 20px; border-radius: 16px;
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  box-shadow: 0 24px 60px rgb(0 0 0 / .4); }
.wt-modal-head { display: flex; align-items: center; gap: 8px; }
.wt-modal-title { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4;
  display: inline-flex; align-items: center; gap: 6px; }
.wt-modal-close { margin-left: auto; }
.wt-modal-section { display: flex; flex-direction: column; gap: 8px;
  border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 12px; }
.wt-modal-section > h4 { margin: 0; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.wt-switchrow { display: flex; align-items: center; justify-content: space-between; gap: 14px;
  padding: 12px 14px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2); }
.wt-switchrow-title { font-size: 13px; font-weight: 500; }
.wt-switchrow-hint { margin: 2px 0 0; font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.wt-switch { position: relative; flex: 0 0 auto; width: 38px; height: 22px; padding: 0; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-3, rgba(128,128,128,.16)); cursor: pointer; }
.wt-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;
  border-radius: 50%; background: var(--dsw-alias-label-secondary); transition: transform .15s ease; }
.wt-switch[data-on="true"] { background: var(--dsw-specific-accent, #4d6bfe); border-color: var(--dsw-specific-accent, #4d6bfe); }
.wt-switch[data-on="true"]::after { transform: translateX(16px); background: #fff; }
.wt-switch:disabled { opacity: .5; cursor: default; }
.wt-pending-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wt-cite-list { display: flex; flex-direction: column; gap: 1px; max-height: 220px; overflow-y: auto;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 4px; }
.wt-cite-row { display: flex; align-items: center; gap: 7px; padding: 5px 6px; border-radius: 6px; }
.wt-cite-row:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); }
.wt-cite-title { flex: 0 1 auto; min-width: 0; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wt-cite-path { flex: 1 1 auto; min-width: 0; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

`



    function installStyles() {
      const element = document.createElement('style')
      element.setAttribute('data-world-tree', '')
      element.textContent = CSS
      document.head.appendChild(element)
      return () => element.remove()
    }

    function post(op, body) {
      return fetch(`/world-tree/${op}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
        cache: 'no-store',
      })
        .then((response) => response.json().catch(() => null))
        .catch(() => null)
    }

    function listToText(list) {
      return Array.isArray(list) ? list.join(', ') : ''
    }

    function textToList(text) {
      return String(text ?? '').split(/[,，]/).map((part) => part.trim()).filter(Boolean)
    }

    /** 条目列第二行：标题和文件名一样时只留目录（「地点」而不是「地点/会呼吸的花海.md」）。 */
    function listPathHint(entry) {
      const rel = String(entry.path ?? '').replace(/\.md$/i, '')
      const parts = rel.split('/')
      const base = parts[parts.length - 1] ?? ''
      const title = String(entry.title ?? '').trim()
      if (title !== '' && base === title) return parts.slice(0, -1).join(' / ')
      return rel
    }

function fmtTime(ms) {
      const date = new Date(ms)
      if (Number.isNaN(date.getTime())) return ''
      const pad = (value) => String(value).padStart(2, '0')
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
        + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
    }

    /** 库选择：自绘下拉（原生 select 的选项文字没法居中）。 */
    function KbPicker({ kbs, value, onChange }) {
      const [open, setOpen] = React.useState(false)
      const ref = React.useRef(null)
      React.useEffect(() => {
        if (!open) return undefined
        const onDown = (event) => {
          if (ref.current !== null && !ref.current.contains(event.target)) setOpen(false)
        }
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopImmediatePropagation()
          setOpen(false)
        }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey, true)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [open])
      const current = kbs.find((entry) => entry.id === value)
      return h('div', { className: 'wt-picker', ref }, [
        h('button', {
          key: 'btn', type: 'button', className: 'wt-picker-btn',
          'aria-haspopup': 'listbox', 'aria-expanded': open,
          title: current === undefined ? '' : tr('kb') + '：' + current.name,
          onClick: () => setOpen(!open),
        }, [
          h('span', { key: 'l' }, current === undefined ? '—' : current.name + ' · ' + current.id),
          h('span', { key: 'c', className: 'wt-picker-caret', 'aria-hidden': true }, '▾'),
        ]),
        open ? h('div', { key: 'menu', className: 'wt-picker-menu', role: 'listbox' },
          kbs.map((entry) => h('button', {
            key: entry.id, type: 'button', role: 'option',
            'aria-selected': entry.id === value,
            className: 'wt-picker-option',
            'data-active': entry.id === value ? 'true' : undefined,
            onClick: () => {
              setOpen(false)
              if (entry.id !== value) onChange(entry.id)
            },
          }, entry.name + ' · ' + entry.id))) : null,
      ])
    }

    /** 标题前的小标：细线画的“世界树”。跟着 currentColor 走，不用彩色 emoji。 */
    function TreeMark() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { verticalAlign: '-3px', marginRight: '6px', opacity: .9 },
      }, [
        h('path', { key: 'stem', d: 'M12 21V8.4' }),
        h('path', { key: 'l', d: 'M12 14.5C9.3 14.1 6.6 12.2 5.4 9' }),
        h('path', { key: 'r', d: 'M12 14.5c2.7-.4 5.4-2.3 6.6-5.5' }),
        h('path', { key: 'root1', d: 'M12 21l-2.6-1.6' }),
        h('path', { key: 'root2', d: 'M12 21l2.6-1.6' }),
        h('circle', { key: 'c0', cx: 12, cy: 5.8, r: 1.8 }),
        h('circle', { key: 'c1', cx: 5, cy: 7, r: 1.6 }),
        h('circle', { key: 'c2', cx: 19, cy: 7, r: 1.6 }),
      ])
    }


    function renderInline(text) {
      const parts = String(text ?? '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
      return parts.map((part, index) => {
        if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return h('strong', { key: index }, part.slice(2, -2))
        if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return h('code', { key: index }, part.slice(1, -1))
        return part
      })
    }

    /** 极简 markdown 阅读排版：标题、列表、引用、段落、**粗体**、`行内码`。 */
    function renderProse(text) {
      const lines = String(text ?? '').split('\n')
      const out = []
      let i = 0
      while (i < lines.length) {
        const line = lines[i]
        if (line.trim() === '') { i += 1; continue }
        const heading = /^(#{1,6})\s+(.*)$/.exec(line)
        if (heading !== null) {
          const level = Math.min(6, heading[1].length + 2)
          out.push(h('h' + level, { key: 'h' + i, className: 'wt-h wt-h' + level }, renderInline(heading[2])))
          i += 1
          continue
        }
        if (/^\s*[-*]\s+/.test(line)) {
          const items = []
          while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^\s*[-*]\s+/, ''))
            i += 1
          }
          out.push(h('ul', { key: 'ul' + i }, items.map((item, index) => h('li', { key: index }, renderInline(item)))))
          continue
        }
        if (/^\s*\d+[.)]\s+/.test(line)) {
          const items = []
          while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''))
            i += 1
          }
          out.push(h('ol', { key: 'ol' + i }, items.map((item, index) => h('li', { key: index }, renderInline(item)))))
          continue
        }
        if (/^>\s?/.test(line)) {
          const quoted = []
          while (i < lines.length && /^>\s?/.test(lines[i])) {
            quoted.push(lines[i].replace(/^>\s?/, ''))
            i += 1
          }
          out.push(h('blockquote', { key: 'q' + i }, renderInline(quoted.join(' '))))
          continue
        }
        const para = []
        while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,6})\s+/.test(lines[i])
          && !/^\s*[-*]\s+/.test(lines[i]) && !/^\s*\d+[.)]\s+/.test(lines[i]) && !/^>\s?/.test(lines[i])) {
          para.push(lines[i])
          i += 1
        }
        if (para.length > 0) out.push(h('p', { key: 'p' + i }, renderInline(para.join(' '))))
      }
      return out
    }

    function WorldTreeSettings() {
      const [kbs, setKbs] = React.useState([])
      const [kb, setKb] = React.useState('')
      const [docs, setDocs] = React.useState([])
      const [query, setQuery] = React.useState('')
      const [onlyBlocked, setOnlyBlocked] = React.useState(false)
      const [selectedPath, setSelectedPath] = React.useState(null)
      const [doc, setDoc] = React.useState(null)
      const [title, setTitle] = React.useState('')
      const [summary, setSummary] = React.useState('')
      const [aliases, setAliases] = React.useState('')
      const [tags, setTags] = React.useState('')
      const [body, setBody] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [loading, setLoading] = React.useState(true)
      const [note, setNote] = React.useState(null)
      const [failed, setFailed] = React.useState(null)
      const [dialog, setDialog] = React.useState(null)
      const [kindFilter, setKindFilter] = React.useState('entry')
      const [docKind, setDocKind] = React.useState('entry')
      const [userNote, setUserNote] = React.useState('')
      const [aiNote, setAiNote] = React.useState('')
      const [source, setSource] = React.useState('')
      const [viewMode, setViewMode] = React.useState('read')
      const [checkedPaths, setCheckedPaths] = React.useState([])
      const [selectMode, setSelectMode] = React.useState(false)
      const [catFilter, setCatFilter] = React.useState('')

      const applyDoc = React.useCallback((fresh) => {
        setDoc(fresh)
        setSelectedPath(fresh === null ? null : fresh.path)
        setTitle(fresh === null ? '' : (fresh.front.title ?? ''))
        setSummary(fresh === null ? '' : (fresh.front.summary ?? ''))
        setAliases(fresh === null ? '' : listToText(fresh.front.aliases))
        setTags(fresh === null ? '' : listToText(fresh.front.tags))
        setBody(fresh === null ? '' : (fresh.body ?? ''))
        setDocKind(fresh === null ? 'entry' : (fresh.front.kind === 'source' ? 'source' : 'entry'))
        setUserNote(fresh === null ? '' : (fresh.front.userNote ?? ''))
        setAiNote(fresh === null ? '' : (fresh.front.aiNote ?? ''))
        setSource(fresh === null ? '' : (fresh.front.source ?? ''))
        setViewMode('read')
      }, [])

      /** 关闭当前条目：清掉选中态与临时提示（点空白处 / Esc / 关闭按钮都走这里）。 */
      const closeDoc = React.useCallback(() => {
        applyDoc(null)
        setFailed(null)
        setNote(null)
        setDialog(null)
      }, [applyDoc])

      const loadList = React.useCallback(async (kbId) => {
        if (kbId === '') return
        const result = await post('list', { kb: kbId })
        if (result !== null && result.ok === true) {
          const list = result.docs ?? []
          setDocs(list)
          setCheckedPaths((prev) => prev.filter((path) => list.some((entry) => entry.path === path)))
        }
        else { setDocs([]); setFailed(tr('errLoad')) }
      }, [])

      const openDoc = React.useCallback(async (path) => {
        const result = await post('read', { kb, path })
        if (result !== null && result.ok === true) { applyDoc(result.doc); setFailed(null); setNote(null) }
        else setFailed(tr('errLoad'))
      }, [kb, applyDoc])

      /** 重新拉库清单。preferKbId：想继续留在哪个库（改名后别被踹回第一个库）。 */
      const boot = React.useCallback(async (preferKbId) => {
        setLoading(true)
        const result = await post('state', {})
        setLoading(false)
        if (result === null || result.ok !== true) { setFailed(tr('errLoad')); return }
        const nextKbs = result.kbs ?? []
        setKbs(nextKbs)
        const wanted = typeof preferKbId === 'string' ? nextKbs.find((entry) => entry.id === preferKbId) : undefined
        const first = wanted ?? nextKbs[0]
        if (first !== undefined) { setKb(first.id); setCatFilter(''); await loadList(first.id) }
      }, [loadList])

      React.useEffect(() => { void boot() }, [boot])

      const switchKb = async (kbId) => {
        setKb(kbId)
        applyDoc(null)
        setNote(null)
        setCatFilter('')
        // 换库就退出多选：两个库里可能有同路径的条目，选中不能带过去。
        setSelectMode(false)
        setCheckedPaths([])
        await loadList(kbId)
      }

      const save = async () => {
        if (doc === null) return
        setBusy(true)
        const result = await post('save', {
          kb, path: doc.path, title, summary,
          aliases: textToList(aliases), tags: textToList(tags), body, mtimeMs: doc.mtimeMs,
          kind: docKind, source, userNote, aiNote,
        })
        setBusy(false)
        if (result !== null && result.ok === true) {
          setNote({ text: tr('saved'), ok: true })
          await loadList(kb)
          const fresh = await post('read', { kb, path: doc.path })
          if (fresh !== null && fresh.ok === true) applyDoc(fresh.doc)
        }
        else if (result !== null && result.code === 'conflict') setFailed(tr('conflict'))
        else setFailed(tr('errLoad'))
      }

      const toggleBlocked = async () => {
        if (doc === null) return
        setBusy(true)
        const next = doc.front.blocked !== true
        const result = await post('block', { kb, path: doc.path, blocked: next })
        setBusy(false)
        if (result !== null && result.ok === true) {
          setNote({ text: next ? tr('blockedBadge') : tr('saved'), ok: true })
          await loadList(kb)
          const fresh = await post('read', { kb, path: doc.path })
          if (fresh !== null && fresh.ok === true) applyDoc(fresh.doc)
        }
        else setFailed(tr('errLoad'))
      }

      const reindex = async () => {
        setBusy(true)
        const result = await post('reindex', { kb })
        setBusy(false)
        if (result !== null && result.ok === true) {
          setNote({ text: tr('noteIndexed'), ok: true })
          await loadList(kb)
        }
        else setFailed(tr('errLoad'))
      }

      // 页内对话框 —— Electron 的 window.prompt 不能用（这正是「新建条目」没反应的原因）。
      const dialogSubmit = async () => {
        if (dialog === null || busy) return
        setBusy(true)
        try {
          if (dialog.kind === 'newdoc') {
            const rel = String(dialog.path ?? '').trim()
            if (rel === '') { setFailed(tr('dialog.pathRequired')); return }
            const result = await post('newdoc', { kb, path: rel, title: dialog.title ?? '', kind: dialog.docKind === 'source' ? 'source' : 'entry' })
            if (result !== null && result.ok === true) {
              setDialog(null)
              setFailed(null)
              await loadList(kb)
              await openDoc(result.path ?? rel)
            }
            else if (result !== null && result.code === 'exists') setFailed(tr('dialog.exists'))
            else if (result !== null && result.code === 'invalid_path') setFailed(tr('dialog.pathRequired'))
            else setFailed(tr('errLoad'))
          }
          else if (dialog.kind === 'newkb') {
            const name = String(dialog.name ?? '').trim()
            if (name === '') { setFailed(tr('dialog.nameRequired')); return }
            const result = await post('newkb', { name, description: dialog.description ?? '' })
            if (result !== null && result.ok === true) {
              setDialog(null)
              setFailed(null)
              await boot(result.kb === undefined ? '' : result.kb.id)
            }
            else setFailed(tr('errLoad'))
          }
          else if (dialog.kind === 'deletebatch') {
            const paths = Array.isArray(dialog.paths) ? dialog.paths : []
            const result = await post('deletemany', { kb, paths })
            if (result !== null && result.ok === true) {
              setDialog(null)
              setCheckedPaths([])
              setSelectMode(false)
              if (doc !== null && paths.includes(doc.path)) applyDoc(null)
              await loadList(kb)
            }
            else setFailed(tr('errLoad'))
          }
          else if (dialog.kind === 'delete') {
            if (doc === null) { setDialog(null); return }
            const result = await post('delete', { kb, path: doc.path })
            if (result !== null && result.ok === true) {
              setDialog(null)
              applyDoc(null)
              await loadList(kb)
            }
            else setFailed(tr('errLoad'))
          }
          else if (dialog.kind === 'renamekb') {
            const name = String(dialog.name ?? '').trim()
            if (name === '') { setFailed(tr('dialog.nameRequired')); return }
            const result = await post('renamekb', { kb, name, description: dialog.description ?? '' })
            if (result !== null && result.ok === true) { setDialog(null); setFailed(null); await boot(kb) }
            else setFailed(tr('errLoad'))
          }
          else if (dialog.kind === 'deletekb') {
            const result = await post('deletekb', { kb })
            if (result !== null && result.ok === true) {
              setDialog(null); applyDoc(null); setFailed(null); await boot()
            }
            else setFailed(result !== null && result.code === 'last_kb' ? tr('dialog.deleteKbLast') : tr('errLoad'))
          }
        }
        finally {
          setBusy(false)
        }
      }

      const onDialogKey = (event) => {
        if (event.key === 'Enter') { event.preventDefault(); void dialogSubmit() }
        if (event.key === 'Escape') setDialog(null)
      }

      const q = query.trim().toLowerCase()
      /** 类目 = 条目路径第一段（人物 / 地点 / 物件 / 概念 / 事件）。 */
      const catOf = (entry) => {
        const cut = String(entry.path ?? '').indexOf('/')
        return cut > 0 ? entry.path.slice(0, cut) : ''
      }
      const catCounts = new Map()
      for (const entry of docs) {
        if ((entry.kind === 'source' ? 'source' : 'entry') !== 'entry') continue
        const cat = catOf(entry)
        if (cat === '') continue
        catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1)
      }
      const CAT_ORDER = ['人物', '地点', '物件', '概念', '事件']
      const cats = [...catCounts.entries()].sort((a, b) => {
        const ia = CAT_ORDER.indexOf(a[0]); const ib = CAT_ORDER.indexOf(b[0])
        if (ia !== -1 || ib !== -1) {
          if (ia === -1) return 1
          if (ib === -1) return -1
          return ia - ib
        }
        return a[0].localeCompare(b[0], 'zh-CN')
      })
      const visible = docs.filter((entry) => {
        if (kindFilter !== 'all' && (entry.kind === 'source' ? 'source' : 'entry') !== kindFilter) return false
        if (catFilter !== '' && catOf(entry) !== catFilter) return false
        if (onlyBlocked && entry.blocked !== true) return false
        if (q === '') return true
        const hay = (entry.title + '\n' + entry.path + '\n' + (entry.tags ?? []).join(',') + '\n' + (entry.aliases ?? []).join(',')).toLowerCase()
        return hay.includes(q)
      })
      const currentKb = kbs.find((entry) => entry.id === kb)
      const allVisibleChecked = visible.length > 0 && visible.every((entry) => checkedPaths.includes(entry.path))
      const toggleChecked = (path) => setCheckedPaths((prev) => (prev.includes(path) ? prev.filter((item) => item !== path) : [...prev, path]))
      const toggleAllVisible = () => setCheckedPaths((prev) => {
        const paths = visible.map((entry) => entry.path)
        if (paths.every((path) => prev.includes(path))) return prev.filter((path) => !paths.includes(path))
        return [...new Set([...prev, ...paths])]
      })

      const stateText = (currentKb === undefined ? '' : tr('count', { n: currentKb.docs ?? 0, c: currentKb.cards ?? 0, b: currentKb.blocked ?? 0 }))
        + (noteText(note) === '' ? '' : ' · ' + noteText(note))

      // 点空白处关闭当前条目：只认「空白」——控件、编辑器、对话框里的点击不算。
      const onSectionClick = (event) => {
        if (doc === null) return
        const target = event.target
        if (target === null || typeof target.closest !== 'function') return
        if (target.closest('.wt-editor, .wt-dialog, button, input, textarea, select, label, a, option')) return
        closeDoc()
      }

      // Esc：对话框开着不抢；多选时先退出多选；否则关闭当前条目。
      const onSectionKeyDown = (event) => {
        if (event.key !== 'Escape' || dialog !== null) return
        if (selectMode) {
          event.stopPropagation()
          setSelectMode(false)
          setCheckedPaths([])
          return
        }
        if (doc === null) return
        event.stopPropagation()
        closeDoc()
      }

      return h('section', {
        className: 'wt-section',
        onClick: onSectionClick,
        onKeyDown: onSectionKeyDown,
      }, [
        h('div', { key: 'head', className: 'wt-head' }, [
          h('h2', { key: 'h', className: 'wt-h2' }, [h(TreeMark, { key: 'i' }), tr('title')]),
          h('p', { key: 'lead', className: 'wt-lead' }, tr('lead')),
        ]),

        h('div', { key: 'toolbar', className: 'wt-toolbar' }, [
          h(KbPicker, {
            key: 'kb', kbs, value: kb,
            onChange: (id) => void switchKb(id),
          }),
          h('div', { key: 'tabs', className: 'wt-tabs', role: 'tablist' }, ['all', 'entry', 'source'].map((value) => h('button', {
            key: value, type: 'button', role: 'tab', 'aria-selected': kindFilter === value,
            className: 'wt-tab', 'data-active': kindFilter === value ? 'true' : undefined,
            onClick: () => { setKindFilter(value); setCatFilter(''); setCheckedPaths([]) },
          }, tr('kind.' + value)))),
          h('input', {
            key: 'q', className: 'wt-input wt-grow', value: query, placeholder: tr('filter'),
            style: { flex: '1 1 200px' },
            onChange: (event) => { setQuery(event.target.value); setCheckedPaths([]) },
          }),
          h('label', { key: 'b', style: { fontSize: '12px', display: 'inline-flex', gap: '5px', alignItems: 'center', color: 'var(--dsw-alias-label-secondary)' } }, [
            h('input', {
              key: 'c', type: 'checkbox', checked: onlyBlocked,
              onChange: (event) => { setOnlyBlocked(event.target.checked); setCheckedPaths([]) },
            }),
            h('span', { key: 't' }, tr('onlyBlocked')),
          ]),
        ]),

        h('div', { key: 'actionsbar', className: 'wt-toolbar wt-toolbar-actions' }, [
          h('button', {
            key: 'nd', className: 'wt-btn', 'data-primary': 'true',
            onClick: () => { setFailed(null); setDialog({ kind: 'newdoc', docKind: 'entry', path: '', title: '' }) },
          }, tr('newDoc')),
          h('button', {
            key: 'ns', className: 'wt-btn',
            onClick: () => { setFailed(null); setDialog({ kind: 'newdoc', docKind: 'source', path: '', title: '' }) },
          }, tr('newSource')),
          h('button', {
            key: 'nb', className: 'wt-btn',
            onClick: () => { setFailed(null); setDialog({ kind: 'newkb', name: '', description: '' }) },
          }, tr('newKb')),
          h('button', { key: 'ri', className: 'wt-btn', onClick: () => void reindex(), disabled: busy }, tr('reindex')),
          h('button', {
            key: 'rn', className: 'wt-btn wt-btn-sm',
            onClick: () => { setFailed(null); setDialog({ kind: 'renamekb', name: currentKb === undefined ? '' : (currentKb.name ?? ''), description: currentKb === undefined ? '' : (currentKb.description ?? '') }) },
          }, tr('renameKb')),
          h('button', {
            key: 'dk', className: 'wt-btn wt-btn-sm', 'data-danger': 'true',
            onClick: () => { setFailed(null); setDialog({ kind: 'deletekb' }) },
          }, tr('deleteKb')),
        ]),

        h('div', { key: 'catrow', className: 'wt-catrow' }, [
          ...(kindFilter === 'source' ? [] : [
            h('span', { key: 'l', className: 'wt-cat-label' }, tr('cat.label')),
            h('button', {
              key: 'all', type: 'button', className: 'wt-cat-chip',
              'data-active': catFilter === '' ? 'true' : undefined, 'aria-pressed': catFilter === '',
              onClick: () => { setCatFilter(''); setCheckedPaths([]) },
            }, tr('cat.all')),
            ...cats.map(([name, n]) => h('button', {
              key: name, type: 'button', className: 'wt-cat-chip',
              'data-active': catFilter === name ? 'true' : undefined, 'aria-pressed': catFilter === name,
              onClick: () => { setCatFilter(catFilter === name ? '' : name); setCheckedPaths([]) },
            }, [name, h('span', { key: 'n', className: 'wt-cat-n' }, String(n))])),
          ]),
          stateText === '' ? null : h('span', { key: 'count', className: 'wt-count wt-count-inline' }, stateText),
        ]),


        loading ? h('p', { key: 'loading', className: 'wt-empty' }, tr('loading')) : null,
        failed === null ? null : h('p', { key: 'err', className: 'wt-note wt-err' }, failed),

        dialog === null ? null : h('div', { key: 'dialog', className: 'wt-dialog' }, dialog.kind === 'newdoc' ? [
          h('p', { key: 't', className: 'wt-dialog-title' }, tr(dialog.docKind === 'source' ? 'dialog.newSourceTitle' : 'dialog.newDocTitle')),
          h('label', { key: 'f1', className: 'wt-field' }, [
            h('span', { key: 'l', className: 'wt-flabel' }, tr('dialog.path')),
            h('input', {
              key: 'i', className: 'wt-input', autoFocus: true, value: dialog.path,
              placeholder: '人物/新人物.md',
              onChange: (event) => setDialog({ ...dialog, path: event.target.value }),
              onKeyDown: onDialogKey,
            }),
          ]),
          h('label', { key: 'f2', className: 'wt-field' }, [
            h('span', { key: 'l', className: 'wt-flabel' }, tr('dialog.title')),
            h('input', {
              key: 'i', className: 'wt-input', value: dialog.title,
              onChange: (event) => setDialog({ ...dialog, title: event.target.value }),
              onKeyDown: onDialogKey,
            }),
          ]),
          h('div', { key: 'a', className: 'wt-row' }, [
            h('button', { key: 'ok', className: 'wt-btn', 'data-primary': 'true', disabled: busy, onClick: () => void dialogSubmit() }, tr('dialog.create')),
            h('button', { key: 'no', className: 'wt-btn', disabled: busy, onClick: () => setDialog(null) }, tr('dialog.cancel')),
          ]),
        ] : dialog.kind === 'newkb' ? [
          h('p', { key: 't', className: 'wt-dialog-title' }, tr('dialog.newKbTitle')),
          h('label', { key: 'f1', className: 'wt-field' }, [
            h('span', { key: 'l', className: 'wt-flabel' }, tr('dialog.name')),
            h('input', {
              key: 'i', className: 'wt-input', autoFocus: true, value: dialog.name,
              onChange: (event) => setDialog({ ...dialog, name: event.target.value }),
              onKeyDown: onDialogKey,
            }),
          ]),
          h('label', { key: 'f2', className: 'wt-field' }, [
            h('span', { key: 'l', className: 'wt-flabel' }, tr('dialog.desc')),
            h('input', {
              key: 'i', className: 'wt-input', value: dialog.description,
              onChange: (event) => setDialog({ ...dialog, description: event.target.value }),
              onKeyDown: onDialogKey,
            }),
          ]),
          h('div', { key: 'a', className: 'wt-row' }, [
            h('button', { key: 'ok', className: 'wt-btn', 'data-primary': 'true', disabled: busy, onClick: () => void dialogSubmit() }, tr('dialog.create')),
            h('button', { key: 'no', className: 'wt-btn', disabled: busy, onClick: () => setDialog(null) }, tr('dialog.cancel')),
          ]),
        ] : dialog.kind === 'renamekb' ? [
          h('p', { key: 't', className: 'wt-dialog-title' }, tr('dialog.renameKbTitle')),
          h('label', { key: 'f1', className: 'wt-field' }, [
            h('span', { key: 'l', className: 'wt-flabel' }, tr('dialog.name')),
            h('input', {
              key: 'i', className: 'wt-input', autoFocus: true, value: dialog.name,
              onChange: (event) => setDialog({ ...dialog, name: event.target.value }),
              onKeyDown: onDialogKey,
            }),
          ]),
          h('label', { key: 'f2', className: 'wt-field' }, [
            h('span', { key: 'l', className: 'wt-flabel' }, tr('dialog.desc')),
            h('input', {
              key: 'i', className: 'wt-input', value: dialog.description,
              onChange: (event) => setDialog({ ...dialog, description: event.target.value }),
              onKeyDown: onDialogKey,
            }),
          ]),
          h('div', { key: 'a', className: 'wt-row' }, [
            h('button', { key: 'ok', className: 'wt-btn', 'data-primary': 'true', disabled: busy, onClick: () => void dialogSubmit() }, tr('save')),
            h('button', { key: 'no', className: 'wt-btn', disabled: busy, onClick: () => setDialog(null) }, tr('dialog.cancel')),
          ]),
        ] : dialog.kind === 'deletekb' ? [
          h('p', { key: 't', className: 'wt-dialog-title' }, tr('dialog.deleteKbTitle')),
          h('p', { key: 'm', className: 'wt-note' }, tr('dialog.confirmDeleteKb', { t: currentKb === undefined ? kb : currentKb.name })),
          h('p', { key: 'n', className: 'wt-note' }, tr('deleteKbNote')),
          h('div', { key: 'a', className: 'wt-row' }, [
            h('button', { key: 'ok', className: 'wt-btn', 'data-danger': 'true', disabled: busy, onClick: () => void dialogSubmit() }, tr('dialog.delete')),
            h('button', { key: 'no', className: 'wt-btn', disabled: busy, onClick: () => setDialog(null) }, tr('dialog.cancel')),
          ]),
        ] : dialog.kind === 'deletebatch' ? [
          h('p', { key: 't', className: 'wt-dialog-title' }, tr('dialog.deleteManyTitle')),
          h('p', { key: 'm', className: 'wt-note' }, tr('dialog.confirmDeleteMany', { n: (dialog.paths ?? []).length })),
          h('div', { key: 'a', className: 'wt-row' }, [
            h('button', { key: 'ok', className: 'wt-btn', 'data-danger': 'true', disabled: busy, onClick: () => void dialogSubmit() }, tr('dialog.delete')),
            h('button', { key: 'no', className: 'wt-btn', disabled: busy, onClick: () => setDialog(null) }, tr('dialog.cancel')),
          ]),
        ] : [
          h('p', { key: 't', className: 'wt-dialog-title' }, tr('dialog.deleteTitle')),
          h('p', { key: 'm', className: 'wt-note' }, tr('dialog.confirmDelete', { t: doc === null ? '' : doc.path })),
          h('div', { key: 'a', className: 'wt-row' }, [
            h('button', { key: 'ok', className: 'wt-btn', 'data-danger': 'true', disabled: busy, onClick: () => void dialogSubmit() }, tr('dialog.delete')),
            h('button', { key: 'no', className: 'wt-btn', disabled: busy, onClick: () => setDialog(null) }, tr('dialog.cancel')),
          ]),
        ]),

        h('div', { key: 'main', className: 'wt-main' }, [
          h('div', { key: 'list', className: 'wt-list' }, [
            selectMode
              ? h('div', { key: 'listhead', className: 'wt-listhead' }, [
                h('label', { key: 'all', className: 'wt-checkall' }, [
                  h('input', {
                    key: 'c', type: 'checkbox', checked: allVisibleChecked,
                    disabled: visible.length === 0, onChange: toggleAllVisible,
                  }),
                  h('span', { key: 't' }, tr('selectAll')),
                ]),
                h('span', { key: 'n', className: 'wt-checkall-n' }, tr('selectedCount', { n: checkedPaths.length })),
                h('button', {
                  key: 'del', type: 'button', className: 'wt-btn wt-btn-sm', 'data-danger': 'true',
                  disabled: checkedPaths.length === 0,
                  onClick: () => { setFailed(null); setDialog({ kind: 'deletebatch', paths: [...checkedPaths] }) },
                }, tr('deleteSelected')),
                h('button', {
                  key: 'out', type: 'button', className: 'wt-btn wt-btn-sm', style: { marginLeft: 'auto' },
                  onClick: () => { setSelectMode(false); setCheckedPaths([]) },
                }, tr('selectDone')),
              ])
              : h('div', { key: 'listbar', className: 'wt-listbar' }, [
                h('span', { key: 'c', className: 'wt-listbar-count' }, tr('listCount', { n: visible.length })),
                h('button', {
                  key: 's', type: 'button', className: 'wt-btn wt-btn-sm', style: { marginLeft: 'auto' },
                  disabled: visible.length === 0,
                  onClick: () => setSelectMode(true),
                }, tr('selectMode')),
              ]),
            visible.length === 0
              ? h('p', { key: 'empty', className: 'wt-empty' }, tr('empty'))
              : visible.map((entry) => h('div', {
                key: entry.path,
                className: 'wt-item-row',
              }, [
                selectMode ? h('input', {
                  key: 'c', type: 'checkbox', className: 'wt-item-check',
                  checked: checkedPaths.includes(entry.path),
                  'aria-label': entry.title === '' ? entry.path : entry.title,
                  onChange: () => toggleChecked(entry.path),
                }) : null,
                h('button', {
                  key: 'b',
                  type: 'button',
                  className: 'wt-item',
                  'data-active': entry.path === selectedPath ? 'true' : undefined,
                  'data-blocked': entry.blocked === true ? 'true' : undefined,
                  onClick: () => void openDoc(entry.path),
                }, [
                  h('span', { key: 'h', className: 'wt-item-head' }, [
                    h('span', { key: 't', className: 'wt-item-title' }, entry.title === '' ? entry.path : entry.title),
                    entry.blocked === true ? h('span', { key: 'b', className: 'wt-kind wt-kind-blocked' }, tr('blockedBadge')) : null,
                  ]),
                  listPathHint(entry) === '' ? null : h('span', { key: 'p', className: 'wt-item-path' }, listPathHint(entry)),
                ]),
              ])),
          ]),

          h('div', { key: 'editor', className: 'wt-editor' }, doc === null
            ? h('div', { className: 'wt-empty-editor' }, [
              h('p', { key: 'a', className: 'wt-empty-big' }, tr('pick')),
              h('p', { key: 'b', className: 'wt-note' }, tr('pickHint')),
            ])
            : [
              h('div', { key: 'head', className: 'wt-doc-head' }, [
                h('div', { key: 'info', className: 'wt-doc-info' }, [
                  h('div', { key: 'p', className: 'wt-doc-path' }, doc.path),
                  h('div', { key: 'm', className: 'wt-doc-meta' },
                    (doc.front.kind === 'source' ? tr('sourceBadge') + ' · ' : '') + tr('updated') + ' ' + fmtTime(doc.mtimeMs)),
                ]),
                h('div', { key: 'right', className: 'wt-row' }, [
                  h('button', {
                    key: 'mode', type: 'button', className: 'wt-btn wt-btn-sm',
                    onClick: () => setViewMode(viewMode === 'read' ? 'edit' : 'read'),
                  }, viewMode === 'read' ? tr('edit') : tr('readMode')),
                  h('button', {
                    key: 'close', type: 'button', className: 'wt-btn wt-btn-sm',
                    onClick: closeDoc, title: tr('closeHint'), 'aria-label': tr('closeHint'),
                  }, tr('close') + ' ✕'),
                ]),
              ]),
              viewMode === 'read'
                ? h('div', { key: 'read', className: 'wt-read' }, docKind === 'source' ? [
                  (userNote === '' && aiNote === '') ? null : h('div', { key: 'notes', className: 'wt-notes' }, [
                    userNote === '' ? null : h('div', { key: 'un', className: 'wt-note' }, [h('b', { key: 'b' }, tr('userNoteField') + '：'), userNote]),
                    aiNote === '' ? null : h('div', { key: 'an', className: 'wt-note' }, [h('b', { key: 'b' }, tr('aiNoteField') + '：'), aiNote]),
                  ]),
                  h('div', { key: 'sec', className: 'wt-read-sec' }, [
                    h('div', { key: 'h', className: 'wt-read-h' }, [
                      h('span', { key: 't' }, tr('sourceBodyField')),
                      h('span', { key: 'n', className: 'wt-read-count' }, tr('charCount', { n: body.length })),
                    ]),
                    h('div', { key: 'box', className: 'wt-read-box' },
                      h('div', { key: 'prose', className: 'wt-prose wt-source-prose' }, renderProse(body))),
                  ]),
                ] : [
                  (summary === '' && aliases.trim() === '' && tags.trim() === '') ? null : h('div', { key: 'meta', className: 'wt-read-meta' }, [
                    summary === '' ? null : h('div', { key: 'sr', className: 'wt-read-metarow' }, [
                      h('span', { key: 'l', className: 'wt-read-metalabel' }, tr('summaryShort')),
                      h('span', { key: 't', className: 'wt-read-summarytext' }, summary),
                    ]),
                    textToList(aliases).length === 0 ? null : h('div', { key: 'ar', className: 'wt-read-metarow' }, [
                      h('span', { key: 'l', className: 'wt-read-metalabel' }, tr('aliasesShort')),
                      h('div', { key: 'c', className: 'wt-chips' }, textToList(aliases).map((alias, index) => h('span', { key: 'a' + index, className: 'wt-chip' }, alias))),
                    ]),
                    textToList(tags).length === 0 ? null : h('div', { key: 'tr', className: 'wt-read-metarow' }, [
                      h('span', { key: 'l', className: 'wt-read-metalabel' }, tr('tagsShort')),
                      h('div', { key: 'c', className: 'wt-chips' }, textToList(tags).map((tag, index) => h('span', { key: 't' + index, className: 'wt-chip wt-chip-tag' }, tag))),
                    ]),
                  ]),
                  h('div', { key: 'sec', className: 'wt-read-sec' }, [
                    h('div', { key: 'h', className: 'wt-read-h' }, [
                      h('span', { key: 't' }, tr('bodyField')),
                      h('span', { key: 'n', className: 'wt-read-count' }, tr('charCount', { n: body.length })),
                    ]),
                    h('div', { key: 'box', className: 'wt-read-box' },
                      h('div', { key: 'prose', className: 'wt-prose' }, renderProse(body))),
                  ]),
                  (source === '' || source === 'ai' || source === 'user')
                    ? null
                    : h('p', { key: 'src', className: 'wt-src-line' }, tr('sourceField') + '：' + source),
                ])
                : [
                  h('div', { key: 'kindrow', className: 'wt-row' }, [
                    h('span', { key: 'l', className: 'wt-flabel' }, tr('kindLabel')),
                    h('button', {
                      key: 'e', type: 'button', className: 'wt-btn wt-btn-sm',
                      'data-primary': docKind === 'entry' ? 'true' : undefined,
                      onClick: () => setDocKind('entry'),
                    }, tr('kind.entry')),
                    h('button', {
                      key: 's', type: 'button', className: 'wt-btn wt-btn-sm',
                      'data-primary': docKind === 'source' ? 'true' : undefined,
                      onClick: () => setDocKind('source'),
                    }, tr('kind.source')),
                  ]),
                  h('label', { key: 'ft', className: 'wt-field' }, [
                    h('span', { key: 'l', className: 'wt-flabel' }, tr('titleField')),
                    h('input', {
                      key: 'i', className: 'wt-input', value: title,
                      onChange: (event) => setTitle(event.target.value),
                    }),
                    docKind === 'source' ? null : h('span', { key: 'h', className: 'wt-hint' }, tr('hintTitle')),
                  ]),
                  docKind === 'source' ? null : h('label', { key: 'fs', className: 'wt-field' }, [
                    h('span', { key: 'l', className: 'wt-flabel' }, tr('summaryField')),
                    h('input', {
                      key: 'i', className: 'wt-input', value: summary,
                      onChange: (event) => setSummary(event.target.value),
                    }),
                    h('span', { key: 'h', className: 'wt-hint' }, tr('hintSummary')),
                  ]),
                  docKind === 'source' ? null : h('div', { key: 'row', className: 'wt-row' }, [
                    h('label', { key: 'fa', className: 'wt-field wt-grow' }, [
                      h('span', { key: 'l', className: 'wt-flabel' }, tr('aliasesField')),
                      h('input', {
                        key: 'i', className: 'wt-input', value: aliases,
                        onChange: (event) => setAliases(event.target.value),
                      }),
                      h('span', { key: 'h', className: 'wt-hint' }, tr('hintAliases')),
                    ]),
                    h('label', { key: 'fg', className: 'wt-field wt-grow' }, [
                      h('span', { key: 'l', className: 'wt-flabel' }, tr('tagsField')),
                      h('input', {
                        key: 'i', className: 'wt-input', value: tags,
                        onChange: (event) => setTags(event.target.value),
                      }),
                      h('span', { key: 'h', className: 'wt-hint' }, tr('hintTags')),
                    ]),
                  ]),
                  doc.front.blocked === true
                    ? h('p', { key: 'blocked', className: 'wt-note wt-ok' }, tr('blockedHint'))
                    : null,
                  h('label', { key: 'fb', className: 'wt-field' }, [
                    h('span', { key: 'l', className: 'wt-flabel' }, tr(docKind === 'source' ? 'sourceBodyField' : 'bodyField') + ' · ' + tr('charCount', { n: body.length })),
                    h('textarea', {
                      key: 'i', className: 'wt-textarea', value: body,
                      onChange: (event) => setBody(event.target.value),
                    }),
                    docKind === 'source' ? null : h('span', { key: 'h', className: 'wt-hint' }, tr('hintBody')),
                  ]),
                  docKind === 'source' ? h('label', { key: 'fun', className: 'wt-field' }, [
                    h('span', { key: 'l', className: 'wt-flabel' }, tr('userNoteField')),
                    h('textarea', {
                      key: 'i', className: 'wt-textarea wt-note-area', value: userNote,
                      onChange: (event) => setUserNote(event.target.value),
                    }),
                    h('span', { key: 'h', className: 'wt-hint' }, tr('hintUserNote')),
                  ]) : null,
                  docKind === 'source' ? h('label', { key: 'fan', className: 'wt-field' }, [
                    h('span', { key: 'l', className: 'wt-flabel' }, tr('aiNoteField')),
                    h('textarea', {
                      key: 'i', className: 'wt-textarea wt-note-area', value: aiNote,
                      onChange: (event) => setAiNote(event.target.value),
                    }),
                    h('span', { key: 'h', className: 'wt-hint' }, tr('hintAiNote')),
                  ]) : null,
                  docKind === 'source' ? null : h('label', { key: 'fsrc', className: 'wt-field' }, [
                    h('span', { key: 'l', className: 'wt-flabel' }, tr('sourceField')),
                    h('input', {
                      key: 'i', className: 'wt-input', value: source,
                      onChange: (event) => setSource(event.target.value),
                    }),
                    h('span', { key: 'h', className: 'wt-hint' }, tr('hintSource')),
                  ]),
                ],
              h('div', { key: 'actions', className: 'wt-actions' }, [
                h('div', { key: 'left', className: 'wt-row' }, [
                  h('button', {
                    key: 'save', className: 'wt-btn', 'data-primary': 'true', disabled: busy,
                    onClick: () => void save(),
                  }, tr('save')),
                  h('button', {
                    key: 'block', className: 'wt-btn', disabled: busy,
                    onClick: () => void toggleBlocked(),
                  }, doc.front.blocked === true ? tr('unblock') : tr('block')),
                ]),
                h('button', {
                  key: 'del', className: 'wt-btn', 'data-danger': 'true', disabled: busy,
                  onClick: () => { setFailed(null); setDialog({ kind: 'delete' }) },
                }, tr('remove')),
              ]),
              h('p', { key: 'tip', className: 'wt-note wt-tip' }, tr('tipTwo')),
            ]),
        ]),
      ])
    }

    function noteText(note) {
      return note === null || note === undefined ? '' : String(note.text ?? '')
    }

    /** 对话级知识库入口：本对话开关（默认关） / 下一答先搜 / 引用条目或整库。 */
    function KnowledgeDock(props) {
      const sessionId = props.sessionId
      const Portal = typeof props.useDocumentPortal === 'function' ? props.useDocumentPortal() : null
      const [open, setOpen] = React.useState(false)
      const [state, setState] = React.useState(null)
      const [pick, setPick] = React.useState(null)
      const [q, setQ] = React.useState('')
      const [busy, setBusy] = React.useState(false)

      const applyState = (result) => {
        if (result !== null && result !== undefined && result.ok === true && result.state !== undefined) setState(result.state)
      }
      const enabled = state !== null && state.enabled === true
      const pendingNow = state !== null && state.pending === true

      React.useEffect(() => {
        if (!open) return undefined
        let alive = true
        void (async () => {
          const got = await post('sessget', { sessionId })
          const list = await post('picklist', {})
          if (!alive) return
          applyState(got)
          if (list !== null && list.ok === true) setPick(list)
        })()
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        window.addEventListener('keydown', onKey, true)
        return () => { alive = false; window.removeEventListener('keydown', onKey, true) }
      }, [open, sessionId])

      // 一进来就读一次会话状态：之前只有打开弹层才读，刷新后「已开」的指示就丢了。
      React.useEffect(() => {
        if (typeof sessionId !== 'string' || sessionId === '') return undefined
        let alive = true
        setState(null) // 切会话：先把上一个对话的状态清掉，别让它的「已开」串过来
        void (async () => {
          const got = await post('sessget', { sessionId })
          if (alive) applyState(got)
        })()
        return () => { alive = false }
      }, [sessionId])

      const setEnabled = async (value) => {
        setBusy(true)
        applyState(await post('sessset', { sessionId, enabled: value }))
        setBusy(false)
      }
      const armPending = async () => {
        setBusy(true)
        applyState(await post('sessset', { sessionId, pending: true }))
        setBusy(false)
      }
      const disarmPending = async () => {
        setBusy(true)
        applyState(await post('sessset', { sessionId, pending: false }))
        setBusy(false)
      }
      const cite = async (body) => {
        setBusy(true)
        applyState(await post('citeadd', { sessionId, ...body }))
        setBusy(false)
      }
      const uncite = async (index) => {
        setBusy(true)
        applyState(await post('citedel', { sessionId, index }))
        setBusy(false)
      }

      const button = h('div', { key: 'dock', className: 'wt-dock' }, [
        h('button', {
          key: 'b', type: 'button', className: 'wt-dock-btn',
          'data-on': enabled ? 'true' : undefined,
          'aria-pressed': enabled,
          title: tr('dock.toggleHint'),
          disabled: busy,
          onClick: () => void setEnabled(!enabled),
        }, [
          h('span', { key: 'i', className: 'wt-dock-ico' }, h(TreeMark, { key: 'g' })),
          h('span', { key: 't' }, tr('dock.button')),
        ]),
        h('button', {
          key: 'm', type: 'button', className: 'wt-dock-more',
          title: tr('dock.manageHint'), 'aria-label': tr('dock.manageHint'),
          onClick: () => setOpen(true),
        }, tr('dock.manage')),
      ])

      if (!open) return button

      const citations = state !== null && Array.isArray(state.citations) ? state.citations : []
      const allDocs = pick !== null && Array.isArray(pick.docs) ? pick.docs : []
      const kbs = pick !== null && Array.isArray(pick.kbs) ? pick.kbs : []
      const needle = q.trim().toLowerCase()
      const visibleDocs = needle === ''
        ? allDocs
        : allDocs.filter((doc) => (doc.title + '\n' + doc.path).toLowerCase().includes(needle))
      const labelOf = (citation) => {
        if (citation.kind === 'kb') {
          const kb = kbs.find((entry) => entry.id === citation.kb)
          return tr('dock.kbAll') + ' · ' + (kb === undefined ? citation.kb : kb.name)
        }
        const found = allDocs.find((doc) => doc.kb === citation.kb && doc.path === citation.path)
        return (found === undefined ? citation.path : found.title) + ' · ' + citation.path
      }
      const isCitedDoc = (doc) => citations.some((c) => c.kind === 'doc' && c.kb === doc.kb && c.path === doc.path)
      const isCitedKb = (kb) => citations.some((c) => c.kind === 'kb' && c.kb === kb.id)

      const modal = h('div', {
        className: 'wt-modal-scrim',
        onMouseDown: (event) => { if (event.target === event.currentTarget) setOpen(false) },
      }, h('div', { className: 'wt-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('dock.title') }, [
        h('div', { key: 'head', className: 'wt-modal-head' }, [
          h('h3', { key: 't', className: 'wt-modal-title' }, [h(TreeMark, { key: 'i' }), tr('dock.title')]),
          h('button', { key: 'c', className: 'wt-btn wt-btn-sm wt-modal-close', onClick: () => setOpen(false) }, tr('dock.close')),
        ]),
        h('div', { key: 'switch', className: 'wt-switchrow' }, [
          h('div', { key: 'l' }, [
            h('div', { key: 't', className: 'wt-switchrow-title' }, tr('dock.enable')),
            h('p', { key: 'h', className: 'wt-switchrow-hint' }, tr('dock.enableHint')),
          ]),
          h('button', {
            key: 's', type: 'button', role: 'switch', className: 'wt-switch',
            'aria-checked': enabled, 'aria-label': tr('dock.enable'),
            'data-on': enabled ? 'true' : undefined, disabled: busy || state === null,
            onClick: () => void setEnabled(!enabled),
          }),
        ]),
        h('div', { key: 'pending', className: 'wt-pending-row' }, [
          h('button', {
            key: 'b', type: 'button', className: 'wt-btn', disabled: busy,
            onClick: () => void (pendingNow ? disarmPending() : armPending()),
          }, pendingNow ? tr('dock.pendingCancel') : tr('dock.pending')),
          h('span', { key: 's', className: pendingNow ? 'wt-note wt-ok' : 'wt-note' },
            pendingNow ? tr('dock.pendingOn') : tr('dock.pendingHint')),
        ]),
        h('div', { key: 'cites', className: 'wt-modal-section' }, [
          h('h4', { key: 't' }, tr('dock.citations') + (citations.length > 0 ? ' · ' + citations.length : '')),
          citations.length === 0
            ? h('p', { key: 'cnone', className: 'wt-note' }, tr('dock.citeNone'))
            : h('div', { key: 'clist', className: 'wt-cite-list' }, citations.map((citation, index) => h('div', {
              key: String(index) + ':' + labelOf(citation),
              className: 'wt-cite-row',
            }, [
              h('span', { key: 't', className: 'wt-cite-title' }, labelOf(citation)),
              h('button', {
                key: 'r', type: 'button', className: 'wt-btn wt-btn-sm',
                onClick: () => void uncite(index),
              }, tr('dock.remove')),
            ]))),
        ]),
        h('div', { key: 'add', className: 'wt-modal-section' }, [
          h('h4', { key: 't' }, tr('dock.addTitle')),
          h('p', { key: 'h', className: 'wt-note' }, tr('dock.addHint')),
          h('input', {
            key: 'search', className: 'wt-input', value: q, placeholder: tr('dock.search'),
            onChange: (event) => setQ(event.target.value),
          }),
          kbs.length === 0 ? null : h('div', { key: 'kbs', className: 'wt-row' }, kbs.map((kb) => h('button', {
            key: kb.id, type: 'button', className: 'wt-btn wt-btn-sm', disabled: busy || isCitedKb(kb),
            onClick: () => void cite({ kind: 'kb', kb: kb.id }),
          }, tr('dock.citeKb') + ' · ' + kb.name + (isCitedKb(kb) ? ' ✓' : '')))),
          h('div', { key: 'docs', className: 'wt-cite-list' }, visibleDocs.length === 0
            ? h('p', { className: 'wt-note' }, tr('dock.empty'))
            : visibleDocs.map((doc) => h('div', { key: doc.kb + ':' + doc.path, className: 'wt-cite-row' }, [
              h('span', { key: 't', className: 'wt-cite-title' }, doc.title === '' ? doc.path : doc.title),
              h('span', { key: 'p', className: 'wt-cite-path' }, doc.path),
              doc.blocked === true ? h('span', { key: 'b', className: 'wt-kind wt-kind-blocked' }, tr('dock.blocked')) : null,
              h('button', {
                key: 'a', type: 'button', className: 'wt-btn wt-btn-sm', disabled: busy || isCitedDoc(doc),
                onClick: () => void cite({ kind: 'doc', kb: doc.kb, path: doc.path }),
              }, isCitedDoc(doc) ? tr('dock.cited') + ' ✓' : tr('dock.citeDoc')),
            ]))),
        ]),
      ]))

            return Portal === null
        ? h(React.Fragment, null, button, modal)
        : h(React.Fragment, null, button, h(Portal, { key: 'portal' }, modal))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        try { localeRef = typeof ctx.get === 'function' ? ctx.get('locale') ?? null : null } catch { localeRef = null }
        ctx.effect(installStyles, 'world-tree: styles')
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'world-tree',
          order: 56,
          label: () => tr('title'),
        }, WorldTreeSettings))
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'world-tree.dock',
          order: 20,
        }, KnowledgeDock))
      },
    }
  },
})
