/**
 * dsh-auto-rag — browser half.
 *
 * Contributes one settings section (`settings.section`, id `auto-rag`) with:
 *   - backend URL + a connectivity probe;
 *   - all retrieval/injection tuning fields;
 *   - a session allow-list editor (blank = capture all sessions);
 *   - one-click backend downloader (git clone from a configurable repo).
 *
 * All operations go through the host's same-origin API at /api/auto-rag.
 * Hand-written ModuleLoader bundle: no build step, React from the shell.
 */
window.__ModuleLoader__.load({
  id: 'dsh-auto-rag',
  factory: require => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback } = React

    const NS = 'settings.autoRag'
    const inject = ['slots', 'locale']
    const API = '/api/auto-rag'

    const DICT = {
      zh: {
        nav: '自动记忆检索',
        loading: '加载中…',
        title: '自动记忆检索',
        subtitle: '把长期对话记忆存到本地 BGE-M3 后端，需要时自动检索并注入参考记忆。',
        backend: '后端服务',
        serviceUrl: '服务地址',
        serviceUrlHint: 'Python BGE-M3 服务的地址，默认 http://127.0.0.1:5000',
        probe: '测试连接',
        probing: '测试中…',
        probeOk: '后端可达',
        probeFail: '连不上后端',
        repo: '后端仓库 Git 地址',
        repoHint: '留空表示不提供一键下载；填后可用下面的按钮把后端代码克隆到本地。',
        backendDir: '后端安装目录',
        backendDirHint: '一键下载会把代码克隆到这个目录。',
        install: '一键下载后端',
        installing: '克隆中…',
        tuning: '检索与注入',
        topK: '检索条数 (topK)',
        minScore: '最低分数阈值',
        injectMaxChars: '注入字数上限',
        contextWindowMs: '上下文窗口（毫秒）',
        searchTimeoutMs: '检索超时（毫秒）',
        writeTimeoutMs: '写入超时（毫秒）',
        sessions: '生效会话 ID',
        sessionsHint: '一行一个会话 ID。留空 = 对所有会话生效。',
        save: '保存设置',
        saving: '保存中…',
        saved: '已保存',
        loadFailed: '加载设置失败：{message}',
        msgOk: '操作成功',
        msgFail: '操作失败：{message}',
        note: '后端依赖（Python、BGE-M3 模型、向量库）不包含在本插件里，需另行安装。保存设置后插件会重新加载。',
      },
      en: {
        nav: 'Auto memory recall',
        loading: 'Loading…',
        title: 'Auto memory recall',
        subtitle: 'Store long-term conversation memory in a local BGE-M3 backend and inject relevant recollections when needed.',
        backend: 'Backend service',
        serviceUrl: 'Service URL',
        serviceUrlHint: 'Address of the Python BGE-M3 service, default http://127.0.0.1:5000',
        probe: 'Test connection',
        probing: 'Testing…',
        probeOk: 'Backend reachable',
        probeFail: 'Cannot reach backend',
        repo: 'Backend Git repository',
        repoHint: 'Leave empty to disable one-click download; fill in to clone the backend locally.',
        backendDir: 'Backend install directory',
        backendDirHint: 'One-click download clones the backend code into this directory.',
        install: 'Download backend',
        installing: 'Cloning…',
        tuning: 'Recall and injection',
        topK: 'Results (topK)',
        minScore: 'Minimum score',
        injectMaxChars: 'Injection char limit',
        contextWindowMs: 'Context window (ms)',
        searchTimeoutMs: 'Search timeout (ms)',
        writeTimeoutMs: 'Write timeout (ms)',
        sessions: 'Session IDs',
        sessionsHint: 'One ID per line. Empty = apply to all sessions.',
        save: 'Save settings',
        saving: 'Saving…',
        saved: 'Saved',
        loadFailed: 'Failed to load settings: {message}',
        msgOk: 'Done',
        msgFail: 'Failed: {message}',
        note: 'Backend dependencies (Python, BGE-M3 model, vector store) are not bundled and must be installed separately. Settings take effect after the plugin reloads.',
      },
    }

    const CSS = `
[data-ar-wrap]{display:flex;flex-direction:column;gap:16px;padding:4px 2px 28px;color-scheme:light dark;}
[data-ar-sec]{display:flex;flex-direction:column;gap:10px;}
[data-ar-h]{font-size:13px;font-weight:600;opacity:.85;padding-top:8px;border-top:1px solid rgba(127,127,127,.18);}
[data-ar-row]{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
[data-ar-grow]{flex:1;min-width:220px;}
[data-ar-label]{font-size:13px;display:flex;flex-direction:column;gap:4px;}
[data-ar-input]{padding:6px 9px;border-radius:7px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;font-size:13px;width:100%;box-sizing:border-box;}
[data-ar-note]{font-size:11px;opacity:.62;line-height:1.5;}
[data-ar-btn]{padding:6px 12px;border-radius:7px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;font-size:13px;cursor:pointer;}
[data-ar-btn]:hover{background:rgba(127,127,127,.12);}
[data-ar-btn][disabled]{opacity:.5;cursor:default;}
[data-ar-btn][data-primary]{border-color:rgba(127,127,127,.5);background:rgba(127,127,127,.12);}
[data-ar-msg]{font-size:12px;opacity:.8;min-height:16px;}
[data-ar-grid]{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;}
[data-ar-textarea]{min-height:90px;resize:vertical;font-family:inherit;}
`

    function t(ctx, key, vars) {
      let s = (ctx.locale?.bind?.(NS)?.(key) ?? DICT.zh[key] ?? key)
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v))
      return s
    }

    async function api(ctx, path, body) {
      const r = await fetch(`${API}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      return r.json()
    }

    function SettingsPage(props) {
      const ctx = props.ctx
      const [cfg, setCfg] = useState(null)
      const [msg, setMsg] = useState('')
      const [busy, setBusy] = useState('')

      const load = useCallback(async () => {
        try {
          const data = await api(ctx, '/state')
          if (!data.ok) throw new Error(data.error || 'unknown')
          setCfg({
            ...data.config,
            sessionText: (data.sessionIds || []).join('\n'),
          })
        } catch (e) { setMsg(t(ctx, 'loadFailed', { message: e?.message || e })) }
      }, [ctx])

      useEffect(() => { load() }, [load])

      const set = (key, value) => setCfg(c => ({ ...c, [key]: value }))
      const num = (key, value) => set(key, Number(value))

      const save = async () => {
        setBusy('save')
        setMsg('')
        try {
          const body = {
            serviceUrl: cfg.serviceUrl,
            topK: cfg.topK,
            minScore: cfg.minScore,
            injectMaxChars: cfg.injectMaxChars,
            contextWindowMs: cfg.contextWindowMs,
            searchTimeoutMs: cfg.searchTimeoutMs,
            writeTimeoutMs: cfg.writeTimeoutMs,
            backendRepo: cfg.backendRepo,
            backendDir: cfg.backendDir,
            sessionIds: (cfg.sessionText || '').split('\n').map(s => s.trim()).filter(Boolean),
          }
          const data = await api(ctx, '/config', body)
          if (!data.ok) throw new Error(data.error || 'unknown')
          setMsg(t(ctx, 'saved'))
        } catch (e) { setMsg(t(ctx, 'msgFail', { message: e?.message || e })) }
        finally { setBusy('') }
      }

      const probe = async () => {
        setBusy('probe'); setMsg('')
        try {
          const data = await api(ctx, '/probe', { url: cfg.serviceUrl })
          setMsg(data.ok ? t(ctx, 'probeOk') : t(ctx, 'probeFail') + (data.error ? `：${data.error}` : ''))
        } catch (e) { setMsg(t(ctx, 'msgFail', { message: e?.message || e })) }
        finally { setBusy('') }
      }

      const install = async () => {
        setBusy('install'); setMsg('')
        try {
          const data = await api(ctx, '/install-backend', { repo: cfg.backendRepo, dir: cfg.backendDir })
          if (!data.ok) throw new Error(data.error || 'unknown')
          setMsg(data.message || t(ctx, 'msgOk'))
        } catch (e) { setMsg(t(ctx, 'msgFail', { message: e?.message || e })) }
        finally { setBusy('') }
      }

      if (!cfg) return h('div', { 'data-ar-wrap': '' }, h('div', { 'data-ar-msg': '' }, t(ctx, 'loading') || '…'))

      const field = (key, labelKey, opts = {}) =>
        h('label', { 'data-ar-label': '' },
          t(ctx, labelKey),
          h('input', {
            'data-ar-input': '',
            type: opts.type || 'text',
            value: cfg[key] ?? '',
            placeholder: opts.placeholder || '',
            onChange: e => opts.num ? num(key, e.target.value) : set(key, e.target.value),
          }),
          opts.hint ? h('span', { 'data-ar-note': '' }, t(ctx, opts.hint)) : null,
        )

      return h('div', { 'data-ar-wrap': '' },
        h('div', {},
          h('div', { 'data-ar-title': '', style: { fontSize: '16px', fontWeight: 600 } }, t(ctx, 'title')),
          h('div', { 'data-ar-note': '' }, t(ctx, 'subtitle')),
        ),

        h('div', { 'data-ar-sec': '' },
          h('div', { 'data-ar-h': '' }, t(ctx, 'backend')),
          field('serviceUrl', 'serviceUrl', { hint: 'serviceUrlHint' }),
          h('div', { 'data-ar-row': '' },
            h('button', { 'data-ar-btn': '', 'data-primary': '', disabled: !!busy, onClick: probe },
              busy === 'probe' ? t(ctx, 'probing') : t(ctx, 'probe')),
          ),
          field('backendRepo', 'repo', { hint: 'repoHint' }),
          field('backendDir', 'backendDir', { hint: 'backendDirHint' }),
          h('div', { 'data-ar-row': '' },
            h('button', { 'data-ar-btn': '', disabled: !!busy, onClick: install },
              busy === 'install' ? t(ctx, 'installing') : t(ctx, 'install')),
          ),
        ),

        h('div', { 'data-ar-sec': '' },
          h('div', { 'data-ar-h': '' }, t(ctx, 'tuning')),
          h('div', { 'data-ar-grid': '' },
            field('topK', 'topK', { type: 'number', num: true }),
            field('minScore', 'minScore', { type: 'number', num: true }),
            field('injectMaxChars', 'injectMaxChars', { type: 'number', num: true }),
            field('contextWindowMs', 'contextWindowMs', { type: 'number', num: true }),
            field('searchTimeoutMs', 'searchTimeoutMs', { type: 'number', num: true }),
            field('writeTimeoutMs', 'writeTimeoutMs', { type: 'number', num: true }),
          ),
        ),

        h('div', { 'data-ar-sec': '' },
          h('div', { 'data-ar-h': '' }, t(ctx, 'sessions')),
          h('textarea', {
            'data-ar-input': '', 'data-ar-textarea': '',
            value: cfg.sessionText || '',
            onChange: e => set('sessionText', e.target.value),
          }),
          h('div', { 'data-ar-note': '' }, t(ctx, 'sessionsHint')),
        ),

        h('div', { 'data-ar-row': '' },
          h('button', { 'data-ar-btn': '', 'data-primary': '', disabled: !!busy, onClick: save },
            busy === 'save' ? t(ctx, 'saving') : t(ctx, 'save')),
        ),
        h('div', { 'data-ar-note': '' }, t(ctx, 'note')),
        h('div', { 'data-ar-msg': '' }, msg),
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), 'auto-rag: dictionaries')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-plugin', 'dsh-auto-rag')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'auto-rag: styles')
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'auto-rag',
        order: 44,
        label: () => t(ctx, 'nav'),
      }, props => h(SettingsPage, { ...props, ctx })))
    }

    exports.apply = apply
    exports.inject = inject
    exports.name = 'dsh-auto-rag'
    return module.exports
  },
})
