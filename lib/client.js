// DSH 插件页里「配置」卡片的浏览器端模块。
//
// 机制（照 dsh-stardew-blind-whale-farmer 的做法）：
//   · package.json 的 dsh.client + exports["./client"] 指向这个文件
//   · DSH 用 window.__ModuleLoader__.load() 加载它
//   · 在 plugins.row.config 插槽里登记一张卡片，插件名旁边才会出现「配置 ›」
//   · 卡片拿到的 form 只能**读写配置项**（form.state / form.mutate），
//     不能直接调后端函数 —— 所以「一键安装」做成一个开关（autoSetup），
//     由 lib/index.js 在后端监听它并执行，进度写回 setupStatus 字段给这里显示。
window.__ModuleLoader__.load({
	id: 'dsh-minecraft-agent',
	factory: (require) => {
		const module = { exports: {} }
		const React = require('react')
		const h = React.createElement
		const PACKAGE = 'dsh-minecraft-agent'
		/** 插件页按 "<包名>#<行 id>" 找配置卡片；cordis.patch.yml 里这一行的 id 就是包名。 */
		const ROW_KEY = PACKAGE + '#' + PACKAGE

		// ── 分组 ────────────────────────────────────────────
		const GROUPS = [
			['setup', '① 一键安装'],
			['server', '② 服务器'],
			['bot', '③ bot'],
			['session', '④ 会话与工具'],
		]

		// ── 字段表：和 lib/index.js 的 FIELD_SPECS 一一对应 ──
		// kind: text | number | boolean | select | readonly
		const FIELDS = [
			// 一键安装
			{ key: 'autoSetup', group: 'setup', label: '一键安装 / 修复', kind: 'boolean',
			  desc: '打开后插件会自动：下载对应版本的 Fabric 服务端 → 装 bot 依赖（mineflayer 等）→ 配好 ops 权限 → 写好 server.properties。'
			        + '装好了这个开关会自动变回关闭，进度看下面的「安装进度」。' },
			{ key: 'setupStatus', group: 'setup', label: '安装进度', kind: 'readonly',
			  desc: '插件自动写入，只读。显示当前在做什么、或者上次失败的原因。' },

			// 服务器
			{ key: 'serverDir', group: 'server', label: '服务端目录', kind: 'text',
			  desc: 'Fabric 服务端放哪（里面会有 fabric-server-launch.jar）。一键安装会在这里创建。' },
			{ key: 'mcPort', group: 'server', label: '服务端端口', kind: 'number', min: 1024, max: 65535,
			  desc: 'Minecraft 服务端监听端口，默认 25565。被占用就换一个（比如 25566）。' },
			{ key: 'difficulty', group: 'server', label: '难度', kind: 'select',
			  options: ['peaceful', 'easy', 'normal', 'hard'],
			  desc: 'peaceful 不刷怪（测试期省心）；normal 是正常生存。' },
			{ key: 'gamemode', group: 'server', label: '默认游戏模式', kind: 'select',
			  options: ['survival', 'creative', 'adventure', 'spectator'],
			  desc: '新玩家进服的默认模式。' },
			{ key: 'worldName', group: 'server', label: '存档名', kind: 'text',
			  desc: 'server.properties 的 level-name。换名字就是开一个新世界。' },
			{ key: 'levelSeed', group: 'server', label: '世界种子', kind: 'text',
			  desc: '留空 = 随机。填一串字符或数字可以复现同一个世界。' },
			{ key: 'onlineMode', group: 'server', label: '正版验证', kind: 'boolean',
			  desc: '局域网自用一般**关掉**（关掉才能用离线账号，bot 才能进服）。' },
			{ key: 'javaPath', group: 'server', label: 'Java 路径', kind: 'text',
			  desc: 'java 21 的可执行文件路径。留空 = 自动在 PATH 和常见安装位置找。' },

			// bot
			{ key: 'botName', group: 'bot', label: 'bot 玩家名', kind: 'text',
			  desc: 'bot 进游戏后用这个名字。也会自动加进 ops.json 给它管理员权限。' },
			{ key: 'ownerName', group: 'bot', label: '主人玩家名', kind: 'text',
			  desc: '只监听这个人的聊天。留空 = 所有玩家说话都听。' },
			{ key: 'host', group: 'bot', label: '服务端地址', kind: 'text',
			  desc: 'bot 连哪。本机就是 127.0.0.1。' },
			{ key: 'controlPort', group: 'bot', label: '控制端口', kind: 'number', min: 1024, max: 65535,
			  desc: '插件和 bot 之间的 HTTP 端口，默认 3008。被占用就换一个。' },
			{ key: 'agentDir', group: 'bot', label: 'bot 程序目录', kind: 'text',
			  desc: 'mc-agent 的目录。留空 = 用包里自带的 agent/。' },
			{ key: 'autoStart', group: 'bot', label: '自动守护 bot', kind: 'boolean',
			  desc: 'bot 掉线/被杀后自动重启。' },
			{ key: 'autoStartServer', group: 'bot', label: '自动拉起服务端', kind: 'boolean',
			  desc: '发现服务端没运行时自动启动它。' },

			// 会话与工具
			{ key: 'gatewayEnabled', group: 'session', label: '提供 minecraft 工具', kind: 'boolean',
			  desc: '所有会话里多一个 minecraft 入口工具。' },
			{ key: 'presetEnabled', group: 'session', label: '创建会话预设', kind: 'boolean',
			  desc: '建一个专用预设，只有用这个预设的会话才有完整的 Minecraft 工具。' },
			{ key: 'presetName', group: 'session', label: '预设名字', kind: 'text' },
			{ key: 'basePreset', group: 'session', label: '基础预设', kind: 'text',
			  desc: '新预设基于哪个已有预设。' },
			{ key: 'actionTimeoutMs', group: 'session', label: '单动作超时（毫秒）', kind: 'number', min: 5000, max: 600000,
			  desc: '一个动作最长等多久。挖矿/砍树这类耗时动作要大一点。' },
		]

		const READONLY = new Set(['setupStatus'])

		// ── 样式 ────────────────────────────────────────────
		const box = { border: '1px solid rgba(128,128,128,.25)', borderRadius: 8, padding: '12px 16px', margin: '16px 0' }
		const hint = { margin: '4px 0 0', fontSize: 12, opacity: 0.7, lineHeight: 1.5 }
		const button = { padding: '6px 16px', borderRadius: 6, border: '1px solid rgba(128,128,128,.35)', background: 'rgba(128,128,128,.12)', cursor: 'pointer' }
		const input = { padding: '4px 8px', borderRadius: 4, border: '1px solid rgba(128,128,128,.35)', background: 'transparent', color: 'inherit', minWidth: 200 }

		function same(a, b) { return a === b || (a == null && b == null) }

		/** 单个字段的输入控件 */
		function Field(props) {
			const { field, value, disabled, onChange } = props
			if (field.kind === 'readonly') {
				return h('div', {
					style: { ...input, opacity: 0.85, minWidth: 320, whiteSpace: 'pre-wrap', padding: '6px 8px', fontSize: 12 },
				}, value ? String(value) : '（还没跑过）')
			}
			if (field.kind === 'boolean') {
				return h('input', { type: 'checkbox', checked: !!value, disabled, onChange: (e) => onChange(e.target.checked) })
			}
			if (field.kind === 'select') {
				return h('select', {
					style: { ...input, minWidth: 160 }, value: value ?? '', disabled,
					onChange: (e) => onChange(e.target.value),
				}, field.options.map((o) => h('option', { key: o, value: o }, o)))
			}
			if (field.kind === 'number') {
				return h('input', {
					type: 'number', style: { ...input, minWidth: 120 }, value: value ?? '', disabled,
					min: field.min, max: field.max,
					onChange: (e) => onChange(e.target.value === '' ? undefined : Number(e.target.value)),
				})
			}
			return h('input', {
				type: 'text', style: { ...input, minWidth: 320 }, value: value ?? '', disabled,
				onChange: (e) => onChange(e.target.value),
			})
		}

		function invalid(field, value) {
			if (value === undefined) return null
			if (field.kind === 'number') {
				if (typeof value !== 'number' || !Number.isFinite(value)) return '要填数字'
				if (field.min !== undefined && value < field.min) return '不能小于 ' + field.min
				if (field.max !== undefined && value > field.max) return '不能大于 ' + field.max
			}
			return null
		}

		// ── 卡片 ────────────────────────────────────────────
		function ConfigCard(props) {
			const form = props.form
			const state = form ? form.state : undefined
			const [draft, setDraft] = React.useState({})
			const [cleared, setCleared] = React.useState({})
			const [message, setMessage] = React.useState(null)
			const [saving, setSaving] = React.useState(false)
			const revision = state ? state.revision : undefined

			// DSH 接受新设置（别处改的，或者刚保存的）后丢掉本地草稿
			React.useEffect(() => { setDraft({}); setCleared({}) }, [revision])

			if (props.view === 'summary') return '服务端路径/难度/模式、bot 名字、一键安装'
			if (!form) return h('p', { style: hint }, 'DSH 还没把这个插件的设置交给页面：确认插件在运行，或者重启一次 DSH。')
			if (state.status === 'loading') return h('p', { style: hint }, '正在读取设置…')
			if (state.status !== 'ready' || !state.value) return h('p', { style: hint }, '这个插件的设置现在读不到（DSH 没有对这个页面开放它）。')

			const current = state.value
			const valueOf = (key) => (key in draft ? draft[key] : current[key])
			const changed = FIELDS.filter((f) => !READONLY.has(f.key)
				&& (cleared[f.key] || (f.key in draft && !same(draft[f.key], current[f.key]))))
			const errors = changed.map((f) => (cleared[f.key] ? null : invalid(f, draft[f.key]))).filter(Boolean)
			const disabled = saving || !state.writable

			const save = async () => {
				const ops = changed.map((f) => (cleared[f.key]
					? { op: 'unset', path: [f.key] }
					: { op: 'set', path: [f.key], value: draft[f.key] }))
				setSaving(true)
				setMessage(null)
				try {
					const ok = await form.mutate(ops, state.revision)
					setMessage(ok ? '已保存，改动会在十几秒内生效。' : 'DSH 没有接受这次修改，已重新读取当前设置。')
					if (ok) { setDraft({}); setCleared({}) }
				} catch (error) {
					setMessage('保存失败：' + (error && error.message ? error.message : String(error)))
				} finally { setSaving(false) }
			}

			const row = (field) => {
				const error = field.key in draft && !cleared[field.key] ? invalid(field, draft[field.key]) : null
				return h('div', { key: field.key, style: { margin: '12px 0' } },
					h('div', { style: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' } },
						h('label', { style: { minWidth: 180, fontWeight: 500 } }, field.label),
						h(Field, {
							field, value: valueOf(field.key), disabled: disabled || READONLY.has(field.key),
							onChange: (v) => {
								if (READONLY.has(field.key)) return
								setDraft({ ...draft, [field.key]: v })
								setCleared({ ...cleared, [field.key]: false })
							},
						})),
					error ? h('p', { style: { ...hint, color: '#e5534b', opacity: 1 } }, error) : null,
					field.desc ? h('p', { style: hint }, field.desc) : null)
			}

			// 一键安装那块：显示进度 + 明确的「我现在要做什么」提示
			const status = String(current.setupStatus || '')
			const installing = /正在|下载|安装/.test(status) && !/完成|失败|已就绪/.test(status)

			return h('div', null,
				GROUPS.map(([id, title]) => {
					const rows = FIELDS.filter((f) => f.group === id)
					if (!rows.length) return null
					return h('section', { key: id, style: box },
						h('h4', { style: { margin: '0 0 4px' } }, title),
						id === 'setup' ? h('p', { style: hint },
							'第一次用：打开「一键安装 / 修复」，剩下的它自己做。'
							+ '需要这台机器装过 Java 21（没有的话会告诉你去哪下载）。') : null,
						id === 'setup' && installing
							? h('p', { style: { ...hint, opacity: 1 } }, '⏳ 正在安装，别关 DSH。进度会在下面自动刷新。')
							: null,
						rows.map(row))
				}),
				h('div', { style: { display: 'flex', alignItems: 'center', gap: 12, position: 'sticky', bottom: 0, padding: '8px 0' } },
					h('button', {
						type: 'button', style: button,
						disabled: disabled || changed.length === 0 || errors.length > 0,
						onClick: save,
					}, saving ? '保存中…' : changed.length > 0 ? '保存 ' + changed.length + ' 项改动' : '保存'),
					changed.length > 0 && !saving
						? h('button', {
							type: 'button', style: button,
							onClick: () => { setDraft({}); setCleared({}); setMessage(null) },
						}, '撤销') : null,
					!state.writable ? h('span', { style: hint }, 'DSH 的配置文件现在不能写入，只能查看。') : null,
					message ? h('span', { style: hint }, message) : null))
		}

		module.exports.name = PACKAGE + '-client'
		module.exports.inject = ['slots']
		module.exports.apply = function apply(ctx) {
			ctx.slots.inject('plugins.row.config', () => ctx.slots.register({ name: 'plugins.row.config', key: ROW_KEY }, ConfigCard))
		}
		module.exports.FIELDS = FIELDS
		return module.exports
	},
})
