/**
 * dsh-compaction-tuning — browser half.
 *
 * Contributes one settings section (`settings.section`, id `compaction-tuning`)
 * that lists this profile's sessions and edits, per session, the automatic
 * compaction threshold and the summary instruction. Everything the page needs
 * comes from the plugin's own same-origin routes under
 * `/api/compaction-tuning`, which the host half serves.
 *
 * Hand-written ModuleLoader bundle: no build step, no dependency beyond the
 * `react` the shell already provides. All colour comes from theme variables so
 * the page survives a scheme switch.
 */
window.__ModuleLoader__.load({
  id: 'dsh-compaction-tuning',
  factory: require => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const { createElement: h, Fragment, useState, useEffect, useMemo, useCallback, useRef } = React

    const NS = 'settings.compactionTuning'
    const inject = ['slots', 'locale']

    /** Host-side branch kinds to dictionary keys; unknown kinds read as fork. */
    const BRANCH_KEYS = { fork: 'branchFork', side: 'branchSide', rewind: 'branchRewind' }

    // ── copy ────────────────────────────────────────────────────────────────
    const DICT = {
      zh: {
        nav: '上下文压缩',
        title: '上下文压缩',
        subtitle: '按会话调整自动压缩的触发阈值和摘要提示词。未单独设置的会话沿用系统默认（窗口的 80%）。',
        loading: '正在加载…',
        loadFailed: '无法连接插件后端',
        listFailed: '会话列表加载失败：{message}',
        retry: '重试',
        refresh: '刷新',
        search: '搜索会话标题或路径',
        sessions: '{count} 个会话',
        emptyList: '没有匹配的会话',
        noSessions: '还没有会话',
        pickOne: '从左侧选择一个会话开始设置',
        live: '运行中',
        branchFork: '分支',
        branchSide: '旁支',
        branchRewind: '回溯',
        custom: '已定制',
        autoOff: '自动压缩已关',
        sectionBehaviour: '自动压缩',
        autoLabel: '启用自动压缩',
        autoHint: '关闭后该会话只在手动执行 /compact 时压缩，达到阈值也不会自动触发。',
        cleanSection: '上下文清洗',
        cleanLabel: '启用上下文清洗',
        cleanHint: '发送前剥离助手的思考块，并把超长工具结果压成头尾两段。压缩仍在原阈值触发，但同样 16% 的保留预算按清洗后的体积计算，能多留几条聊天记录。会话记录本身不改，关闭即恢复原文。',
        sectionThreshold: '触发阈值',
        thresholdLabel: '上下文占用达到',
        thresholdFollow: '跟随系统默认',
        thresholdCustom: '自定义阈值',
        thresholdDefault: '默认 {baseline}',
        thresholdHint: '默认 {baseline}。调低会更早压缩，单轮保留的原文更少；调高会更晚压缩，但留给模型输出的余量更少。',
        sectionPrompt: '摘要提示词',
        promptHint: '替换内置的摘要指令。留空表示使用系统默认。',
        promptPlaceholder: '留空则使用系统默认提示词',
        showDefault: '查看系统默认',
        hideDefault: '收起默认',
        defaultFraming: '以下为系统默认指令的原文（英文，插件不做改写）：',
        restoreDefault: '恢复默认',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        saveFailed: '保存失败：{message}',
        reset: '清除该会话设置',
        resetDone: '已恢复系统默认',
        resetAll: '清除全部',
        resetAllAsk: '确认清除全部？',
        resetAllConfirm: '清除所有会话的压缩设置？此操作不可撤销。',
        compactNow: '立即压缩',
        compacting: '压缩中…',
        compactHint: '按自动压缩策略执行：先剪掉超大工具输出，保留最近约 16% 原文，只压缩更早的平衡区间。替换不可还原。',
        compactDone: '已压缩 {nodes} 个节点，释放约 {tokens}',
        compactNothing: '没有可安全压缩的历史',
        compactFailed: '压缩失败：{message}',
        compactNotLive: '该会话未在当前进程中打开，无法手动压缩',
        pressure: '当前占用 {used} / {window}（{percent}）',
        pressureUnknown: '该会话尚未记录上下文占用',
        liveOnly: '手动压缩需要会话在当前进程中打开',
        unsaved: '有未保存的改动',
        counter: '{used} / {max} 字',
        errorBusy: '该会话正在运行或已有压缩在进行，请稍后再试。',
        errorCancelled: '压缩已取消。',
        errorChanged: '压缩期间历史被改写，请重试。',
        errorSummary: '摘要没有比原文更短，压缩被放弃。提示词太长时会出现这种情况。',
        errorCommit: '压缩提交阶段出错。',
        errorPersistence: '压缩完成，但会话未能保存。',
      },
      en: {
        nav: 'Context compaction',
        title: 'Context compaction',
        subtitle: 'Per-session trigger threshold and summary instruction. Sessions without an override keep the system default (80% of the window).',
        loading: 'Loading…',
        loadFailed: 'Cannot reach the plugin backend',
        listFailed: 'Could not load the session list: {message}',
        retry: 'Retry',
        refresh: 'Refresh',
        search: 'Search title or path',
        sessions: '{count} sessions',
        emptyList: 'No matching session',
        noSessions: 'No sessions yet',
        pickOne: 'Pick a session on the left to configure it',
        live: 'Open',
        branchFork: 'Branch',
        branchSide: 'Side',
        branchRewind: 'Rewind',
        custom: 'Customized',
        autoOff: 'Automatic off',
        sectionBehaviour: 'Automatic compaction',
        autoLabel: 'Enable automatic compaction',
        autoHint: 'When off, this session compacts only on an explicit /compact, even past the threshold.',
        cleanSection: 'Context cleaning',
        cleanLabel: 'Enable context cleaning',
        cleanHint: 'Drops assistant reasoning blocks and squeezes oversized tool results to head and tail before each request. Compaction still fires at the original threshold, but the same 16% retention budget is priced after cleaning, so more messages fit. The saved session stays intact; turn it off to restore the originals.',
        sectionThreshold: 'Trigger threshold',
        thresholdLabel: 'Compact when the context reaches',
        thresholdFollow: 'Follow the system default',
        thresholdCustom: 'Custom threshold',
        thresholdDefault: 'Default {baseline}',
        thresholdHint: 'Default {baseline}. Lower compacts earlier and keeps less verbatim history; higher compacts later but leaves less room for model output.',
        sectionPrompt: 'Summary instruction',
        promptHint: 'Replaces the built-in instruction. Empty means the system default.',
        promptPlaceholder: 'Empty uses the system default instruction',
        showDefault: 'Show the default',
        hideDefault: 'Hide the default',
        defaultFraming: 'The system default instruction, verbatim:',
        restoreDefault: 'Restore default',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        saveFailed: 'Could not save: {message}',
        reset: 'Clear this session',
        resetDone: 'Back to the system default',
        resetAll: 'Clear all',
        resetAllAsk: 'Clear everything?',
        resetAllConfirm: 'Clear the compaction settings of every session? This cannot be undone.',
        compactNow: 'Compact now',
        compacting: 'Compacting…',
        compactHint: 'Uses the automatic policy: prune oversized tool output first, keep the recent ~16% verbatim, and compress only the older balanced span. The replacement cannot be undone.',
        compactDone: 'Compacted {nodes} nodes, freeing about {tokens}',
        compactNothing: 'No history can be compacted safely',
        compactFailed: 'Compaction failed: {message}',
        compactNotLive: 'This session is not open in this process, so it cannot be compacted now',
        pressure: '{used} / {window} ({percent}) in use',
        pressureUnknown: 'No context usage recorded for this session yet',
        liveOnly: 'Compacting now requires the session to be open in this process',
        unsaved: 'Unsaved changes',
        counter: '{used} / {max} characters',
        errorBusy: 'This session is running or already compacting. Try again when it is idle.',
        errorCancelled: 'Compaction was cancelled.',
        errorChanged: 'The history changed during compaction. Try again.',
        errorSummary: 'The summary was not smaller than the text it replaces, so compaction was abandoned. An over-long instruction can cause this.',
        errorCommit: 'Compaction failed while committing.',
        errorPersistence: 'Compaction finished, but the session could not be saved.',
      },
    }

    // ── styles ──────────────────────────────────────────────────────────────
    const CSS = `
.ct_root { display: flex; flex-direction: column; gap: 16px; height: 100%; min-height: 0; }
.ct_head { display: flex; flex-direction: column; gap: 4px; flex: 0 0 auto; }
.ct_title { font-size: 15px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.ct_sub { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.ct_body { display: flex; gap: 16px; min-height: 0; flex: 1; align-items: stretch; }
.ct_list { width: 300px; flex: 0 0 300px; display: flex; flex-direction: column; min-height: 0;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.ct_listhead { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); flex: 0 0 auto; }
.ct_listtitle { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.ct_search { flex: 1; min-width: 0; height: 26px; padding: 0 8px; font: inherit; font-size: 12px; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.ct_search:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
.ct_rows { flex: 1; overflow-y: auto; padding: 4px; display: flex; flex-direction: column; gap: 2px; }
.ct_row { display: flex; flex-direction: column; gap: 2px; padding: 7px 8px; border-radius: 7px; cursor: pointer;
  border: 1px solid transparent; background: transparent; text-align: left; font: inherit; color: inherit; width: 100%; }
.ct_row:hover { background: var(--dsw-alias-bg-layer-2); }
.ct_row[data-on='true'] { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-brand-primary); }
.ct_row:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.ct_rowtop { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ct_rowname { flex: 1; min-width: 0; font-size: 12px; color: var(--dsw-alias-label-primary);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ct_rowmeta { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ct_dot { width: 6px; height: 6px; border-radius: 50%; flex: 0 0 auto; background: var(--dsw-alias-state-success-primary); }
.ct_tag { font-size: 10px; line-height: 1; padding: 2px 5px; border-radius: 4px; white-space: nowrap;
  border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.ct_tag[data-tone='brand'] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.ct_tag[data-tone='warn'] { border-color: var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-state-warn-primary); }
.ct_panel { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.ct_panelscroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; padding: 14px 14px 0; }
.ct_placeholder { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 160px;
  font-size: 12px; color: var(--dsw-alias-label-secondary); border: 1px dashed var(--dsw-alias-border-l1); border-radius: 10px; text-align: center; padding: 16px; }
.ct_phname { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); word-break: break-all; }
.ct_phmeta { font-size: 11px; color: var(--dsw-alias-label-secondary); word-break: break-all; }
.ct_block { display: flex; flex-direction: column; gap: 8px; padding-bottom: 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.ct_block:last-of-type { border-bottom: none; padding-bottom: 0; }
.ct_blocktitle { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.ct_hint { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.ct_hint[data-tone='warn'] { color: var(--dsw-alias-state-warn-primary); }
.ct_switchrow { display: flex; align-items: center; gap: 10px; }
.ct_switch { position: relative; width: 34px; height: 20px; flex: 0 0 auto; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); padding: 0; }
.ct_switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%;
  background: var(--dsw-alias-label-secondary); transition: transform .15s ease, background .15s ease; }
.ct_switch[data-on='true'] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.ct_switch[data-on='true']::after { transform: translateX(16px); background: var(--dsw-alias-bg-base); }
.ct_switch:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ct_switchlabel { font-size: 12px; color: var(--dsw-alias-label-primary); }
.ct_sliderrow { display: flex; align-items: center; gap: 10px; }
.ct_slider { flex: 1; min-width: 0; accent-color: var(--dsw-alias-brand-primary); }
.ct_slider:disabled { opacity: .45; }
.ct_value { width: 76px; flex: 0 0 76px; text-align: right; font-size: 12px; font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary); white-space: nowrap; }
.ct_value[data-muted='true'] { color: var(--dsw-alias-label-secondary); }
.ct_textarea { width: 100%; box-sizing: border-box; min-height: 132px; resize: vertical; padding: 8px 10px;
  font: inherit; font-size: 12px; line-height: 1.6; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.ct_textarea:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
.ct_defaultbox { font-size: 11px; line-height: 1.6; white-space: pre-wrap; word-break: break-word;
  padding: 8px 10px; border-radius: 8px; border: 1px dashed var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); max-height: 220px; overflow: auto; }
.ct_footer { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 12px 14px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
.ct_spacer { flex: 1; }
.ct_button { height: 28px; padding: 0 12px; font: inherit; font-size: 12px; border-radius: 6px; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.ct_button:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.ct_button:disabled { opacity: .5; cursor: default; }
.ct_button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.ct_button[data-kind='primary'] { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base); font-weight: 600; }
.ct_button[data-kind='ghost'] { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }
.ct_button[data-kind='ghost']:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.ct_button[data-kind='danger'] { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.ct_button[data-kind='danger']:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.ct_status { flex: 0 0 auto; font-size: 12px; line-height: 1.5; padding: 0 14px 12px; }
.ct_status:empty { display: none; }
.ct_status[data-tone='ok'] { color: var(--dsw-alias-state-success-primary); }
.ct_status[data-tone='warn'] { color: var(--dsw-alias-state-warn-primary); }
.ct_status[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }
.ct_status[data-tone='muted'] { color: var(--dsw-alias-label-secondary); }
.ct_banner { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12px; line-height: 1.5;
  padding: 8px 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-state-error-primary);
  color: var(--dsw-alias-state-error-primary); }
.ct_bar { position: relative; height: 4px; border-radius: 999px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }
.ct_barfill { position: absolute; inset: 0 auto 0 0; background: var(--dsw-alias-brand-primary); border-radius: 999px; }
.ct_barmark { position: absolute; top: -2px; bottom: -2px; width: 1px; background: var(--dsw-alias-state-warn-primary); }
`

    // ── helpers ─────────────────────────────────────────────────────────────
    const API = (() => {
      try {
        return new URL('api/compaction-tuning', document.baseURI).pathname
      } catch {
        return '/api/compaction-tuning'
      }
    })()

    /** POST/GET helper. A payload with `ok: false` is a failure, not a result. */
    async function api(path, options) {
      const { timeout = 20_000, ...fetchOptions } = options ?? {}
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeout)
      try {
        const response = await fetch(`${API}${path}`, { ...fetchOptions, redirect: 'error', signal: controller.signal })
        const text = await response.text()
        let payload
        try {
          payload = text === '' ? {} : JSON.parse(text)
        } catch {
          payload = { ok: false, error: text.slice(0, 200) }
        }
        if (payload?.ok === false) {
          const failure = new Error(payload.error ?? `HTTP ${response.status}`)
          // Keep the backend's failure class so the page can localize it.
          failure.code = payload.code
          throw failure
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return payload
      } finally {
        clearTimeout(timer)
      }
    }

    const post = (path, body, timeout) => api(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      ...(timeout === undefined ? {} : { timeout }),
    })

    function kilo(value) {
      const n = Math.round(Number(value) || 0)
      if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`
      if (n >= 1000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K`
      return String(n)
    }

    function percent(value) {
      const n = Number(value) || 0
      return `${(n * 100).toFixed(n * 100 >= 10 ? 0 : 1)}%`
    }

    function ago(ts, zh) {
      if (!ts) return ''
      const seconds = Math.max(1, Math.round((Date.now() - ts) / 1000))
      if (seconds < 60) return zh ? `${seconds} 秒前` : `${seconds}s ago`
      const minutes = Math.round(seconds / 60)
      if (minutes < 60) return zh ? `${minutes} 分钟前` : `${minutes}m ago`
      const hours = Math.round(minutes / 60)
      if (hours < 24) return zh ? `${hours} 小时前` : `${hours}h ago`
      const days = Math.round(hours / 24)
      if (days < 30) return zh ? `${days} 天前` : `${days}d ago`
      return new Date(ts).toLocaleDateString()
    }

    function baseName(path) {
      if (typeof path !== 'string' || path === '') return ''
      const parts = path.split(/[\\/]/).filter(Boolean)
      return parts.length === 0 ? path : parts[parts.length - 1]
    }

    /** The active locale tag, read defensively so a snapshot change cannot blank the page. */
    function localeTag(ctx) {
      try {
        const snapshot = typeof ctx.locale?.getLocale === 'function' ? ctx.locale.getLocale() : ctx.locale?.getSnapshot?.()
        const value = snapshot?.active ?? ctx.locale?.locale
        if (typeof value === 'string') return value
      } catch {
        // Fall through to the document language.
      }
      return typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en'
    }

    function sessionLabel(session, zh) {
      if (session.title) return session.title
      const dir = baseName(session.cwd)
      if (dir) return zh ? `${dir} 的新会话` : `New session in ${dir}`
      return `${zh ? '会话' : 'Session'} ${String(session.id).slice(0, 8)}`
    }

    /** Map the compaction backend's failure codes onto localized sentences. */
    function compactFailureText(t, code, fallback) {
      if (code === 'not-live') return t('compactNotLive')
      if (code === 'unavailable') return t('compactFailed', { message: fallback })
      const key = `error${String(code ?? '').replace(/^./, (c) => c.toUpperCase())}`
      const localized = t(key)
      if (typeof localized === 'string' && localized !== key) return localized
      return t('compactFailed', { message: fallback })
    }

    // ── page ────────────────────────────────────────────────────────────────
    function SettingsPage(props) {
      const { ctx } = props
      const t = ctx.locale.bind(NS)
      const zh = String(localeTag(ctx)).toLowerCase().startsWith('zh')

      const [data, setData] = useState({ status: 'loading', payload: null, error: '' })
      const [query, setQuery] = useState('')
      const [selectedId, setSelectedId] = useState('')
      const [draft, setDraft] = useState({ auto: true, useDefaultThreshold: true, thresholdRatio: 0.8, instruction: '', clean: false })
      const [busy, setBusy] = useState('')
      const [status, setStatus] = useState({ tone: 'muted', text: '' })
      const [showDefault, setShowDefault] = useState(false)
      const [confirmResetAll, setConfirmResetAll] = useState(false)
      const previousSelection = useRef('')

      /** Load the payload, keeping whatever we already showed if the refresh fails. */
      const load = useCallback(async () => {
        try {
          const payload = await api('/state')
          setData({ status: 'ready', payload, error: '' })
          return payload
        } catch (error) {
          const message = String(error?.message ?? error)
          setData(current => (current.payload === null
            ? { status: 'error', payload: null, error: message }
            : { ...current, error: message }))
          return null
        }
      }, [])

      useEffect(() => {
        let alive = true
        api('/state')
          .then(payload => { if (alive) setData({ status: 'ready', payload, error: '' }) })
          .catch(error => {
            if (alive) setData({ status: 'error', payload: null, error: String(error?.message ?? error) })
          })
        return () => { alive = false }
      }, [])

      const sessions = data.payload?.sessions ?? []
      const baseline = data.payload?.baselineRatio ?? 0.8
      const limits = data.payload?.limits ?? { minRatio: 0.05, maxRatio: 0.95, instructionLimit: 20000 }
      const defaultInstruction = data.payload?.defaultInstruction ?? ''

      const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase()
        if (needle === '') return sessions
        return sessions.filter(session => (
          sessionLabel(session, zh).toLowerCase().includes(needle)
          || String(session.cwd ?? '').toLowerCase().includes(needle)
          || String(session.id).toLowerCase().includes(needle)
        ))
      }, [sessions, query, zh])

      const selected = useMemo(
        () => sessions.find(session => session.id === selectedId) ?? null,
        [sessions, selectedId],
      )

      // Reset the draft when the selection changes or the saved settings move.
      // The status line is only cleared on a selection change, so an action's
      // own confirmation survives the refresh that follows it.
      const savedKey = selected === null ? '' : JSON.stringify(selected.settings)
      useEffect(() => {
        if (previousSelection.current !== selectedId) {
          previousSelection.current = selectedId
          setStatus({ tone: 'muted', text: '' })
          setConfirmResetAll(false)
        }
        if (selected === null) {
          setDraft({ auto: true, useDefaultThreshold: true, thresholdRatio: baseline, instruction: '', clean: false })
          return
        }
        setDraft({
          auto: selected.settings?.auto !== false,
          clean: selected.settings?.clean === true,
          useDefaultThreshold: selected.settings?.thresholdRatio === undefined || selected.settings?.thresholdRatio === null,
          thresholdRatio: selected.settings?.thresholdRatio ?? baseline,
          instruction: selected.settings?.instruction ?? '',
        })
      }, [selectedId, savedKey])

      const savedAuto = selected?.settings?.auto !== false
      const savedRatio = selected?.settings?.thresholdRatio ?? null
      const savedInstruction = selected?.settings?.instruction ?? ''
      const savedClean = selected?.settings?.clean === true
      const dirty = selected !== null && (
        draft.auto !== savedAuto
        || draft.clean !== savedClean
        || (draft.useDefaultThreshold ? savedRatio !== null : (savedRatio === null || draft.thresholdRatio !== savedRatio))
        || draft.instruction !== savedInstruction
      )

      const effectiveRatio = draft.useDefaultThreshold ? baseline : draft.thresholdRatio
      const isAuto = draft.auto
      const sliderDisabled = !isAuto || draft.useDefaultThreshold

      const save = async () => {
        if (selected === null) return
        setBusy('save')
        setStatus({ tone: 'muted', text: t('saving') })
        try {
          await post('/session', {
            sessionId: selected.id,
            auto: draft.auto,
            clean: draft.clean,
            thresholdRatio: draft.useDefaultThreshold ? null : draft.thresholdRatio,
            instruction: draft.instruction,
          })
          await load()
          setStatus({ tone: 'ok', text: t('saved') })
        } catch (error) {
          setStatus({ tone: 'error', text: t('saveFailed', { message: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }

      const reset = async () => {
        if (selected === null) return
        setBusy('reset')
        try {
          await post('/reset', { sessionId: selected.id })
          await load()
          setStatus({ tone: 'ok', text: t('resetDone') })
        } catch (error) {
          setStatus({ tone: 'error', text: t('saveFailed', { message: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }

      const resetAll = async () => {
        if (!confirmResetAll) {
          setConfirmResetAll(true)
          return
        }
        setConfirmResetAll(false)
        setBusy('resetAll')
        try {
          await post('/reset', { all: true })
          await load()
          setStatus({ tone: 'ok', text: t('resetDone') })
        } catch (error) {
          setStatus({ tone: 'error', text: t('saveFailed', { message: String(error?.message ?? error) }) })
        } finally {
          setBusy('')
        }
      }

      const compact = async () => {
        if (selected === null) return
        setBusy('compact')
        setStatus({ tone: 'muted', text: t('compacting') })
        try {
          const result = await post('/compact', { sessionId: selected.id }, 190_000)
          if (result.compacted) {
            setStatus({
              tone: 'ok',
              text: t('compactDone', { nodes: result.shadowedNodes ?? 0, tokens: kilo(result.shadowedTokens ?? 0) }),
            })
          } else {
            setStatus({ tone: 'muted', text: t('compactNothing') })
          }
          await load()
        } catch (error) {
          setStatus({ tone: 'error', text: compactFailureText(t, error?.code, String(error?.message ?? error)) })
        } finally {
          setBusy('')
        }
      }

      const head = h('div', { className: 'ct_head' },
        h('div', { className: 'ct_title' }, t('title')),
        h('div', { className: 'ct_sub' }, t('subtitle')))

      if (data.status === 'loading' && data.payload === null) {
        return h('div', { className: 'ct_root' }, head,
          h('div', { className: 'ct_placeholder' }, t('loading')))
      }

      if (data.payload === null) {
        return h('div', { className: 'ct_root' }, head,
          h('div', { className: 'ct_placeholder' },
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' } },
              h('span', null, `${t('loadFailed')} — ${data.error}`),
              h('button', { type: 'button', className: 'ct_button', onClick: load }, t('retry')))))
      }

      const list = h('div', { className: 'ct_list' },
        h('div', { className: 'ct_listhead' },
          h('span', { className: 'ct_listtitle' }, t('sessions', { count: filtered.length })),
          h('input', {
            className: 'ct_search',
            type: 'search',
            value: query,
            placeholder: t('search'),
            'aria-label': t('search'),
            onChange: event => setQuery(event.target.value),
          })),
        h('div', { className: 'ct_rows', role: 'list' },
          filtered.length === 0
            ? h('div', { className: 'ct_rowmeta', style: { padding: '12px 8px' } },
              sessions.length === 0 ? t('noSessions') : t('emptyList'))
            : filtered.map(session => {
              const label = sessionLabel(session, zh)
              const custom = session.settings !== null && session.settings !== undefined
              const autoOff = session.settings?.auto === false
              const on = session.id === selectedId
              return h('button', {
                key: session.id,
                type: 'button',
                className: 'ct_row',
                role: 'listitem',
                'data-on': on ? 'true' : 'false',
                'aria-current': on ? 'true' : undefined,
                onClick: () => setSelectedId(session.id),
                title: `${label}\n${session.cwd ?? ''}\n${session.id}`,
              },
              h('div', { className: 'ct_rowtop' },
                session.live ? h('span', { className: 'ct_dot', 'aria-hidden': 'true' }) : null,
                h('span', { className: 'ct_rowname' }, label),
                session.branch ? h('span', {
                  className: 'ct_tag', 'data-tone': 'muted', title: String(session.branch),
                }, t(BRANCH_KEYS[session.branch] ?? 'branchFork')) : null,
                custom ? h('span', { className: 'ct_tag', 'data-tone': autoOff ? 'warn' : 'brand' },
                  autoOff ? t('autoOff') : t('custom')) : null),
              h('div', { className: 'ct_rowmeta' },
                [baseName(session.cwd), ago(session.createdAt, zh)].filter(Boolean).join(' · ')))
            })))

      const statusLine = status.text === ''
        ? (dirty ? h('div', { className: 'ct_status', 'data-tone': 'muted' }, t('unsaved')) : null)
        : h('div', { className: 'ct_status', 'data-tone': status.tone, role: 'status', 'aria-live': 'polite' }, status.text)

      if (selected === null) {
        const body = h('div', { className: 'ct_body' }, list,
          h('div', { className: 'ct_placeholder' }, t('pickOne')))
        return h('div', { className: 'ct_root' }, head,
          data.error === '' ? null : h('div', { className: 'ct_banner' },
            h('span', null, t('listFailed', { message: data.error })),
            h('button', { type: 'button', className: 'ct_button', onClick: load }, t('retry'))),
          body,
          statusLine)
      }

      const usage = selected.usage
      const usagePercent = usage && usage.contextWindow ? usage.totalTokens / usage.contextWindow : null
      const bar = usagePercent === null ? null : h('div', { className: 'ct_bar', 'aria-hidden': 'true' },
        h('div', { className: 'ct_barfill', style: { width: `${Math.min(100, Math.max(0, usagePercent * 100))}%` } }),
        h('div', { className: 'ct_barmark', style: { left: `${Math.min(100, Math.max(0, effectiveRatio * 100))}%` } }))

      const panel = h('div', { className: 'ct_panel' },
        h('div', { className: 'ct_panelscroll' },
          h('div', null,
            h('div', { className: 'ct_phname' }, sessionLabel(selected, zh)),
            h('div', { className: 'ct_phmeta' },
              [
                selected.live ? t('live') : null,
                baseName(selected.cwd),
                ago(selected.createdAt, zh),
              ].filter(Boolean).join(' · '))),

          // behaviour
          h('div', { className: 'ct_block' },
            h('div', { className: 'ct_blocktitle' }, t('sectionBehaviour')),
            h('div', { className: 'ct_switchrow' },
              h('button', {
                type: 'button',
                className: 'ct_switch',
                role: 'switch',
                'aria-checked': isAuto ? 'true' : 'false',
                'data-on': isAuto ? 'true' : 'false',
                'aria-label': t('autoLabel'),
                onClick: () => setDraft(current => ({ ...current, auto: !current.auto })),
              }),
              h('span', { className: 'ct_switchlabel' }, t('autoLabel'))),
            h('div', { className: 'ct_hint' }, t('autoHint'))),

          // request-time context cleaning
          h('div', { className: 'ct_block' },
            h('div', { className: 'ct_blocktitle' }, t('cleanSection')),
            h('div', { className: 'ct_switchrow' },
              h('button', {
                type: 'button',
                className: 'ct_switch',
                role: 'switch',
                'aria-checked': draft.clean ? 'true' : 'false',
                'data-on': draft.clean ? 'true' : 'false',
                'aria-label': t('cleanLabel'),
                onClick: () => setDraft(current => ({ ...current, clean: !current.clean })),
              }),
              h('span', { className: 'ct_switchlabel' }, t('cleanLabel'))),
            h('div', { className: 'ct_hint' }, t('cleanHint'))),

          // threshold
          h('div', { className: 'ct_block' },
            h('div', { className: 'ct_blocktitle' }, t('sectionThreshold')),
            h('div', { className: 'ct_sliderrow' },
              h('span', { className: 'ct_hint', style: { whiteSpace: 'nowrap' } }, t('thresholdLabel')),
              h('input', {
                className: 'ct_slider',
                type: 'range',
                min: String(limits.minRatio),
                max: String(limits.maxRatio),
                step: '0.01',
                value: String(effectiveRatio),
                disabled: sliderDisabled,
                'aria-label': t('thresholdLabel'),
                'aria-valuetext': percent(effectiveRatio),
                onChange: event => setDraft(current => ({
                  ...current,
                  useDefaultThreshold: false,
                  thresholdRatio: Number(event.target.value),
                })),
              }),
              h('span', {
                className: 'ct_value',
                'data-muted': draft.useDefaultThreshold ? 'true' : 'false',
              }, draft.useDefaultThreshold
                ? t('thresholdDefault', { baseline: percent(baseline) })
                : percent(effectiveRatio))),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('button', {
                type: 'button',
                className: 'ct_button',
                'data-kind': draft.useDefaultThreshold ? 'primary' : 'ghost',
                'aria-pressed': draft.useDefaultThreshold ? 'true' : 'false',
                disabled: !isAuto,
                onClick: () => setDraft(current => ({ ...current, useDefaultThreshold: true })),
              }, t('thresholdFollow')),
              h('button', {
                type: 'button',
                className: 'ct_button',
                'data-kind': draft.useDefaultThreshold ? 'ghost' : 'primary',
                'aria-pressed': draft.useDefaultThreshold ? 'false' : 'true',
                disabled: !isAuto,
                onClick: () => setDraft(current => ({
                  ...current,
                  useDefaultThreshold: false,
                  thresholdRatio: current.useDefaultThreshold ? baseline : current.thresholdRatio,
                })),
              }, t('thresholdCustom'))),
            h('div', { className: 'ct_hint' }, t('thresholdHint', { baseline: percent(baseline) })),
            usagePercent === null
              ? h('div', { className: 'ct_hint' }, t('pressureUnknown'))
              : h(Fragment, null,
                bar,
                h('div', { className: 'ct_hint' },
                  t('pressure', {
                    used: kilo(usage.totalTokens),
                    window: kilo(usage.contextWindow),
                    percent: percent(usagePercent),
                  })))),

          // instruction
          h('div', { className: 'ct_block' },
            h('div', { className: 'ct_blocktitle' }, t('sectionPrompt')),
            h('div', { className: 'ct_hint' }, t('promptHint')),
            h('textarea', {
              className: 'ct_textarea',
              value: draft.instruction,
              placeholder: t('promptPlaceholder'),
              maxLength: limits.instructionLimit ?? 20000,
              spellCheck: false,
              'aria-label': t('sectionPrompt'),
              onChange: event => setDraft(current => ({ ...current, instruction: event.target.value })),
            }),
            h('div', { className: 'ct_hint' },
              t('counter', { used: draft.instruction.length, max: limits.instructionLimit ?? 20000 })),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('button', {
                type: 'button',
                className: 'ct_button',
                'data-kind': 'ghost',
                onClick: () => setShowDefault(value => !value),
              }, showDefault ? t('hideDefault') : t('showDefault')),
              h('button', {
                type: 'button',
                className: 'ct_button',
                'data-kind': 'ghost',
                disabled: draft.instruction === '',
                onClick: () => setDraft(current => ({ ...current, instruction: '' })),
              }, t('restoreDefault'))),
            showDefault
              ? h(Fragment, null,
                h('div', { className: 'ct_hint' }, t('defaultFraming')),
                h('div', { className: 'ct_defaultbox' }, defaultInstruction))
              : null),

          // consequence of the manual action
          h('div', { className: 'ct_block' },
            h('div', { className: 'ct_hint', 'data-tone': 'warn' }, t('compactHint')))),
        h('div', { className: 'ct_footer' },
          h('button', {
            type: 'button',
            className: 'ct_button',
            'data-kind': 'primary',
            disabled: busy !== '' || !dirty,
            onClick: save,
          }, busy === 'save' ? t('saving') : t('save')),
          h('button', {
            type: 'button',
            className: 'ct_button',
            disabled: busy !== '' || (selected.settings === null || selected.settings === undefined),
            onClick: reset,
          }, t('reset')),
          h('button', {
            type: 'button',
            className: 'ct_button',
            disabled: busy !== '' || !selected.live,
            title: selected.live ? t('compactHint') : t('liveOnly'),
            onClick: compact,
          }, busy === 'compact' ? t('compacting') : t('compactNow')),
          h('span', { className: 'ct_spacer' }),
          h('button', {
            type: 'button',
            className: 'ct_button',
            'data-kind': 'danger',
            disabled: busy !== '',
            title: t('resetAllConfirm'),
            onClick: resetAll,
          }, confirmResetAll ? t('resetAllAsk') : t('resetAll')),
          h('button', {
            type: 'button',
            className: 'ct_button',
            'data-kind': 'ghost',
            disabled: busy !== '',
            onClick: load,
          }, t('refresh'))))

      return h('div', { className: 'ct_root' }, head,
        data.error === '' ? null : h('div', { className: 'ct_banner' },
          h('span', null, t('listFailed', { message: data.error })),
          h('button', { type: 'button', className: 'ct_button', onClick: load }, t('retry'))),
        h('div', { className: 'ct_body' }, list, panel),
        statusLine)
    }

    // ── registration ────────────────────────────────────────────────────────
    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), 'compaction-tuning: dictionaries')

      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-plugin', 'dsh-compaction-tuning')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'compaction-tuning: styles')

      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'compaction-tuning',
        order: 40,
        label: () => t('nav'),
      }, props => h(SettingsPage, { ...props, ctx })))
    }

    exports.apply = apply
    exports.inject = inject
    exports.name = 'compaction-tuning'
    return module.exports
  },
})
