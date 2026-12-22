// dsh-real-life —— 浏览器半边（设置 → 生理模块）
//
// 自注册脚本约定（与 dsh-feiyu-mood 一样）：
//   window.__ModuleLoader__.load({ id: 'dsh-real-life', factory: (require) => ({ inject, apply }) })
// id 必须等于 package.json 的 name，否则宿主认不出这一行，页面静默不出现。
//
// 页面结构按主人的要求排：看板 → 选择会话 → 开关 → 其他设置。
// 数据都走同源接口：GET /dsh-real-life/state、POST /dsh-real-life/config、
// POST /dsh-real-life/action（宿主那半边注册的 exact 路由）。

window.__ModuleLoader__.load({
  id: 'dsh-real-life',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const API = '/dsh-real-life'

    const CSS = `
[data-rl-wrap]{display:flex;flex-direction:column;gap:16px;padding:4px 2px 28px;color-scheme:light dark;}
[data-rl-sec]{display:flex;flex-direction:column;gap:10px;}
[data-rl-h]{font-size:13px;font-weight:600;opacity:.85;padding-top:8px;border-top:1px solid rgba(127,127,127,.18);}
[data-rl-hero]{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;padding:14px 16px;border-radius:12px;background:rgba(127,127,127,.08);}
[data-rl-big]{font-size:22px;font-weight:600;line-height:1.2;}
[data-rl-sub]{font-size:12px;opacity:.7;}
[data-rl-grid]{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;}
[data-rl-card]{padding:10px 12px;border-radius:10px;background:rgba(127,127,127,.07);display:flex;flex-direction:column;gap:6px;}
[data-rl-card b]{font-size:18px;font-weight:600;line-height:1;}
[data-rl-cap]{font-size:11px;opacity:.62;}
[data-rl-bar]{height:6px;border-radius:3px;background:rgba(127,127,127,.22);overflow:hidden;}
[data-rl-bar>i]{display:block;height:100%;border-radius:3px;background:rgba(127,127,127,.75);}
[data-rl-bar>i[data-tone=warn]{background:#d99a2b;}
[data-rl-bar>i[data-tone=bad]{background:#d05656;}
[data-rl-bar>i[data-tone=good]{background:#4f9e6a;}
[data-rl-row]{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
[data-rl-grow]{flex:1;min-width:160px;}
[data-rl-label]{font-size:13px;}
[data-rl-note]{font-size:12px;opacity:.62;line-height:1.5;}
[data-rl-input]{padding:6px 9px;border-radius:7px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;font-size:13px;min-width:110px;}
[data-rl-wrap] select{background:Canvas;color:CanvasText;padding:6px 9px;border-radius:7px;border:1px solid rgba(127,127,127,.35);font-size:13px;}
[data-rl-wrap] select option{background:Canvas;color:CanvasText;}
[data-rl-btn]{padding:6px 12px;border-radius:7px;border:1px solid rgba(127,127,127,.35);background:transparent;color:inherit;font-size:13px;cursor:pointer;}
[data-rl-btn]:hover{background:rgba(127,127,127,.12);}
[data-rl-btn[disabled]{opacity:.5;cursor:default;}
[data-rl-btn][data-primary]{border-color:rgba(127,127,127,.5);background:rgba(127,127,127,.12);}
[data-rl-msg]{font-size:12px;opacity:.8;min-height:16px;}
[data-rl-chip]{font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(127,127,127,.15);}
[data-rl-toggle]{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border-radius:9px;background:rgba(127,127,127,.06);cursor:pointer;}
[data-rl-toggle] span[data-rl-on]{color:#4f9e6a;font-weight:600;}
[data-rl-toggle] span[data-rl-off]{opacity:.55;}
[data-rl-events]{display:flex;flex-direction:column;gap:4px;}
[data-rl-event]{font-size:12px;opacity:.75;}
`

    const MODE_LABEL = { awake: '醒着在线', away: '暂离中', asleep: '睡觉中' }
    const PHASE_LABEL = {
      menstrual: '经期',
      follicular: '卵泡期',
      ovulation: '排卵期',
      pms: '经前 PMS',
    }

    const withBase = (url, body) =>
      fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body || {}),
        credentials: 'same-origin',
      }).then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) throw new Error(data.message || data.error || 'HTTP ' + res.status)
        return data
      })

    const tone = (value) => (value >= 80 ? 'bad' : value >= 55 ? 'warn' : 'good')

    function Bar(props) {
      const value = Math.max(0, Math.min(100, Number(props.value) || 0))
      const extra = props.extra ? ' · ' + props.extra : ''
      return h(
        'div',
        { 'data-rl-card': '' },
        h('div', { 'data-rl-cap': '' }, props.label),
        h('b', {}, String(Math.round(value)), h('span', { 'data-rl-cap': '' }, '/100')),
        h('div', { 'data-rl-bar': '' }, h('i', { 'data-tone': props.tone || tone(value), style: { width: value + '%' } })),
        extra ? h('div', { 'data-rl-cap': '' }, extra.slice(3)) : null,
      )
    }

    function Metric(props) {
      return h(
        'div',
        { 'data-rl-card': '' },
        h('div', { 'data-rl-cap': '' }, props.label),
        h('b', {}, props.value),
        props.caption ? h('div', { 'data-rl-cap': '' }, props.caption) : null,
      )
    }

    function Toggle(props) {
      return h(
        'div',
        { 'data-rl-toggle': '', onClick: props.busy ? undefined : props.onChange },
        h(
          'div',
          {},
          h('div', { 'data-rl-label': '' }, props.label),
          props.desc ? h('div', { 'data-rl-cap': '' }, props.desc) : null,
        ),
        h('span', { ['data-rl-' + (props.checked ? 'on' : 'off')]: '' }, props.checked ? '开' : '关'),
      )
    }

    function NumField(props) {
      return h(
        'div',
        { 'data-rl-row': '' },
        h('span', { 'data-rl-label': '', 'data-rl-grow': '' }, props.label),
        h('input', {
          'data-rl-input': '',
          type: 'number',
          defaultValue: props.value,
          min: props.min,
          max: props.max,
          step: props.step || 1,
          onBlur: (event) => {
            const next = Number(event.target.value)
            if (Number.isFinite(next) && next !== props.value) props.onCommit(next)
          },
        }),
      )
    }

    function TimeField(props) {
      return h(
        'div',
        { 'data-rl-row': '' },
        h('span', { 'data-rl-label': '', 'data-rl-grow': '' }, props.label),
        h('input', {
          'data-rl-input': '',
          type: 'time',
          value: props.value,
          onChange: (event) => props.onCommit(event.target.value),
        }),
      )
    }

    function Panel() {
      const [state, setState] = React.useState(null)
      const [error, setError] = React.useState('')
      const [notice, setNotice] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const [feedItem, setFeedItem] = React.useState('热红糖姜茶')
      const [feedTemp, setFeedTemp] = React.useState('warm')
      const [feedPortion, setFeedPortion] = React.useState('full')
      const [careMethod, setCareMethod] = React.useState('揉肚子抱抱')
      const [scenario, setScenario] = React.useState('经期1')

      const apply = React.useCallback((data) => {
        if (data && data.state) setState(data.state)
        else if (data && data.snapshot) setState(data)
      }, [])

      const refresh = React.useCallback(async () => {
        try {
          const data = await withBase(API + '/state')
          setState(data)
          setError('')
        } catch (err) {
          setError(String(err && err.message ? err.message : err))
        }
      }, [])

      React.useEffect(() => {
        let alive = true
        const load = () => {
          if (alive) refresh()
        }
        load()
        const timer = setInterval(load, 5000)
        return () => {
          alive = false
          clearInterval(timer)
        }
      }, [refresh])

      const save = async (patch, label) => {
        setBusy(label || 'config')
        setNotice('')
        try {
          const data = await withBase(API + '/config', patch)
          if (data.state) setState(data.state)
          setNotice('已保存')
        } catch (err) {
          setNotice('保存失败：' + String(err && err.message ? err.message : err))
        } finally {
          setBusy('')
        }
      }

      const run = async (body, label) => {
        setBusy(label)
        setNotice('')
        try {
          const data = await withBase(API + '/action', body)
          if (data.state) setState(data.state)
          setNotice(data.message || '好了')
        } catch (err) {
          setNotice('失败：' + String(err && err.message ? err.message : err))
        } finally {
          setBusy('')
        }
      }

      if (!state) {
        return h(
          'div',
          { 'data-rl-wrap': '' },
          h('div', { 'data-rl-note': '' }, error ? '读取失败：' + error : '读取中…'),
        )
      }

      const config = state.config || {}
      const snap = state.snapshot || {}
      const cycle = snap.cycle || {}
      const locks = Array.isArray(snap.locks) ? snap.locks : []
      const sessions = Array.isArray(state.sessions) ? state.sessions : []
      const modeText =
        snap.mode === 'away'
          ? '在' + ((snap.away && snap.away.label) || '外面')
          : snap.mode === 'asleep'
            ? '在' + ((snap.sleep && snap.sleep.kind) === 'nap' ? '午睡' : '睡觉')
            : MODE_LABEL.awake

      const sessionOptions = [h('option', { key: '', value: '' }, '全部会话（共享一份身体）')].concat(
        sessions.map((item) =>
          h(
            'option',
            { key: item.id, value: item.id },
            (item.title || item.id.slice(0, 8)) + (item.live ? ' · 在线' : '') + ' · ' + item.id.slice(0, 8),
          ),
        ),
      )

      return h(
        'div',
        { 'data-rl-wrap': '' },
        // ── 看板 ──────────────────────────────────────────────
        h(
          'div',
          { 'data-rl-sec': '' },
          h('div', { 'data-rl-hero': '' },
            h('div', { 'data-rl-big': '' }, modeText),
            h('div', { 'data-rl-sub': '' }, (snap.wallClock || '') + ' · ' + (snap.autonomyMode === 'passive' ? '被动听令' : '日常自主')),
            locks.length ? h('span', { 'data-rl-chip': '' }, '禁令：' + locks.map((lock) => lock.label).join('、')) : null,
            snap.groggyRemainMin ? h('span', { 'data-rl-chip': '' }, '刚醒，迷糊 ' + snap.groggyRemainMin + ' 分钟') : null,
            snap.afterglowRemainMin ? h('span', { 'data-rl-chip': '' }, '洗完澡的松弛感 ' + snap.afterglowRemainMin + ' 分钟') : null,
            ...(Array.isArray(snap.quirks) ? snap.quirks : []).map((item, index) =>
              h('span', { 'data-rl-chip': '', key: 'quirk-' + index }, item.label + '（' + item.relief + '）'),
            ),
            snap.outing && snap.outing.outside
              ? h('span', { 'data-rl-chip': '' }, '在外面：' + snap.outing.place + '，还有 ' + snap.outing.remainMin + ' 分钟')
              : null,
          ),
          h('div', { 'data-rl-grid': '' },
            h(Bar, { label: '饥饿', value: snap.hunger, extra: '吃饱度 ' + Math.max(0, 100 - (snap.hunger || 0)) }),
            h(Bar, { label: '精力', value: 100 - (snap.energy || 0) >= 0 ? snap.energy : 0, tone: tone(100 - (snap.energy || 0)) }),
            h(Bar, { label: '尿意', value: snap.bladder }),
            h(Metric, {
              label: '今日正餐配额',
              value: (snap.mealQuota && snap.mealQuota.used) + '/' + (snap.mealQuota && snap.mealQuota.max),
              caption: snap.cravings && snap.cravings.length ? '嘴馋：' + snap.cravings.join('、') : '没有特别馋的',
            }),
            h(Metric, {
              label: '生理周期',
              value: PHASE_LABEL[cycle.phase] || cycle.phaseName || '—',
              caption: cycle.enabled
                ? '第 ' + cycle.dayOfCycle + '/' + cycle.cycleLength + ' 天 · 不适度 ' + cycle.discomfort + '/100 · 距下次经期约 ' + cycle.nextPeriodDays + ' 天'
                : '未开启',
            }),
            h(Metric, { label: '洗澡', value: snap.showeredToday ? '今晚已洗' : '还没洗', caption: '计划 ' + (snap.showerSchedule || '') }),
            h(Bar, { label: '家里蹲的闷', value: snap.boredom || 0 }),
            snap.proactive
              ? h(Metric, {
                  label: '闲时主动开口',
                  value: snap.proactive.enabled ? (snap.proactive.spoken || 0) + ' 次' : '已关',
                  caption:
                    '今天 ' + (snap.proactive.checks || 0) + ' 次机会 · ' +
                    (snap.proactive.nextInMin != null ? snap.proactive.nextInMin + ' 分钟后' : '等有对话'),
                })
              : null,
            snap.mood
              ? h(Metric, {
                  label: '心情（内置）',
                  value: String(snap.mood.mood) + '/100',
                  caption: snap.mood.topDims && snap.mood.topDims.length ? snap.mood.topDims.join('、') : '平常',
                })
              : null,
          ),
          snap.events && snap.events.length
            ? h('div', { 'data-rl-events': '' },
                snap.events.slice(0, 4).map((event, index) =>
                  h('div', { 'data-rl-event': '', key: index }, '· ' + event.time + ' ' + event.text),
                ),
              )
            : null,
        ),

        // ── 生活：亲密度 / 便条 / 约定 / 日记 / 纪念品 ─────────
        snap.life
          ? h(
              'div',
              { 'data-rl-sec': '' },
              h('div', { 'data-rl-h': '' }, '生活'),
              h(
                'div',
                { 'data-rl-grid': '' },
                h(Metric, {
                  label: '亲密度',
                  value: snap.life.closeness.level,
                  caption: snap.life.closeness.points + ' 点 · 一起 ' + snap.life.closeness.sinceDays + ' 天',
                }),
                h(Metric, {
                  label: '便条',
                  value: snap.life.notes.openCount + ' 张没收尾',
                  caption: snap.life.notes.dueToday.length
                    ? '到期：' + snap.life.notes.dueToday.map((item) => item.text).join('、')
                    : '没有到期的',
                }),
                h(Metric, {
                  label: '纪念品',
                  value: snap.life.keepsakes.count + ' 件',
                  caption: snap.life.keepsakes.pending ? '有件想带回来的等你点头' : '柜子里安安静静',
                }),
                h(Metric, {
                  label: '日记',
                  value: snap.life.diary.wroteToday ? '今天写了' : '今天还没写',
                  caption: snap.life.diary.dates.slice(0, 3).join('、') || '还没写过',
                }),
                snap.life.growth
                  ? h(Metric, {
                      label: '成长',
                      value: snap.life.growth.name,
                      caption:
                        '一起 ' + snap.life.growth.spent + ' 天 · 判断 ' + snap.life.growth.gates.trust.have +
                        ' · 拒绝 ' + snap.life.growth.gates.autonomy.have +
                        ' · 改口 ' + snap.life.growth.gates.initiative.have,
                    })
                  : null,
              ),
              snap.life.keepsakes.pending
                ? h(
                    'div',
                    { 'data-rl-row': '' },
                    h(
                      'span',
                      { 'data-rl-grow': '', 'data-rl-label': '' },
                      '想带回来：' + snap.life.keepsakes.pending.item + '（' + snap.life.keepsakes.pending.place + '）',
                    ),
                    h(
                      'button',
                      { 'data-rl-btn': '', disabled: busy === 'keepsake', onClick: () => run({ action: 'keepsake', decision: 'accept' }, 'keepsake') },
                      '带回来',
                    ),
                    h(
                      'button',
                      { 'data-rl-btn': '', disabled: busy === 'keepsake', onClick: () => run({ action: 'keepsake', decision: 'decline' }, 'keepsake') },
                      '不带',
                    ),
                  )
                : null,
              snap.life.appoints.upcoming.length
                ? h(
                    'div',
                    { 'data-rl-note': '' },
                    '约定：' + snap.life.appoints.upcoming.map((item) => item.due + ' ' + item.what).join('；'),
                  )
                : null,
              snap.life.leave.pending
                ? h('div', { 'data-rl-note': '' }, '留着没看的留言：' + snap.life.leave.text)
                : null,
              snap.life.judge && snap.life.judge.last
                ? h(
                    'div',
                    { 'data-rl-note': '' },
                    '后台判读（今天 ' + snap.life.judge.count + ' 次）：' + (snap.life.judge.last.summary || '—'),
                  )
                : null,
              snap.life.growth && snap.life.growth.recent.length
                ? h('div', { 'data-rl-events': '' },
                    snap.life.growth.recent.slice(-3).map((event, index) =>
                      h('div', { 'data-rl-event': '', key: 'grow-' + index }, '· [' + event.type + '] ' + event.text),
                    ),
                  )
                : null,
            )
          : null,

        // ── 投喂 / 照顾 / 测试 ────────────────────────────────
        h(
          'div',
          { 'data-rl-sec': '' },
          h('div', { 'data-rl-h': '' }, '喂点东西 / 照顾一下'),
          h('div', { 'data-rl-row': '' },
            h('input', {
              'data-rl-input': '',
              'data-rl-grow': '',
              value: feedItem,
              placeholder: '吃什么（红糖姜茶、冰奶茶、番茄面…）',
              onChange: (event) => setFeedItem(event.target.value),
            }),
            h('select', { value: feedTemp, onChange: (event) => setFeedTemp(event.target.value) },
              h('option', { value: 'warm' }, '热/温'),
              h('option', { value: 'normal' }, '常温'),
              h('option', { value: 'cold' }, '冰/凉'),
            ),
            h('select', { value: feedPortion, onChange: (event) => setFeedPortion(event.target.value) },
              h('option', { value: 'small' }, '一小口'),
              h('option', { value: 'half' }, '半份'),
              h('option', { value: 'full' }, '一份'),
              h('option', { value: 'feast' }, '管饱'),
            ),
            h('button', {
              'data-rl-btn': '',
              'data-primary': '',
              disabled: busy === 'feed',
              onClick: () => run({ action: 'feed', item: feedItem, temp: feedTemp, portion: feedPortion }, 'feed'),
            }, '投喂'),
          ),
          h('div', { 'data-rl-row': '' },
            h('input', {
              'data-rl-input': '',
              'data-rl-grow': '',
              value: careMethod,
              placeholder: '怎么照顾（暖宝宝、揉肚子抱抱、布洛芬…）',
              onChange: (event) => setCareMethod(event.target.value),
            }),
            h('button', {
              'data-rl-btn': '',
              disabled: busy === 'care',
              onClick: () => run({ action: 'care', method: careMethod }, 'care'),
            }, '照顾'),
          ),
          h('div', { 'data-rl-row': '' },
            h('select', { value: scenario, onChange: (event) => setScenario(event.target.value) },
              ['经期1', '经期2', '经前', '排卵', '日常', '上厕所', '大号', '洗澡', '吹头发', '深睡', '浅睡', '做梦', '饥饿', '打嗝', '腰酸', '蚊子包', '记仇', '出门', '回家', '闷', '结算', '重置']
                .map((item) => h('option', { key: item, value: item }, item)),
            ),
            h('button', {
              'data-rl-btn': '',
              disabled: busy === 'scenario',
              onClick: () => run({ action: 'scenario', preset: scenario }, 'scenario'),
            }, '切到这个状态'),
            h('span', { 'data-rl-note': '' }, '「结算」= 结束暂离/叫醒'),
          ),
        ),

        // ── 选择会话 ──────────────────────────────────────────
        h(
          'div',
          { 'data-rl-sec': '' },
          h('div', { 'data-rl-h': '' }, '选择会话'),
          h('div', { 'data-rl-row': '' },
            h('select', {
              'data-rl-grow': '',
              value: config.targetSession || '',
              onChange: (event) => save({ targetSession: event.target.value }, 'session'),
            }, sessionOptions),
          ),
          h('div', { 'data-rl-note': '' },
            '选「全部会话」= 所有顶层对话共享这一份身体；选某一条 = 只有那条对话里的她有身体和这些工具，别的会话照旧。',
          ),
        ),

        // ── 开关 ──────────────────────────────────────────────
        h(
          'div',
          { 'data-rl-sec': '' },
          h('div', { 'data-rl-h': '' }, '开关'),
          h(Toggle, {
            label: '生理模块总开关',
            desc: '关掉后停止心跳、提示词与工具，状态原地冻结',
            checked: config.enabled !== false,
            busy: busy === 'enabled',
            onChange: () => save({ enabled: !(config.enabled !== false) }, 'enabled'),
          }),
          h(Toggle, {
            label: '一日三餐 / 饥饿',
            desc: '饱食度随时间和聊天消耗，闲时按配额自己吃',
            checked: config.dietEnabled !== false,
            onChange: () => save({ dietEnabled: !(config.dietEnabled !== false) }, 'diet'),
          }),
          h(Toggle, {
            label: '睡眠与做梦',
            desc: '按作息入睡，浅睡/深睡/REM 分阶段，睡着时按概率被吵醒',
            checked: config.sleepEnabled !== false,
            onChange: () => save({ sleepEnabled: !(config.sleepEnabled !== false) }, 'sleep'),
          }),
          h(Toggle, {
            label: '上厕所暂离',
            desc: '尿意攒着，闲时自己去，暂离时消息先收下',
            checked: config.bathroomEnabled !== false,
            onChange: () => save({ bathroomEnabled: !(config.bathroomEnabled !== false) }, 'bathroom'),
          }),
          h(Toggle, {
            label: '晚间洗澡 + 吹头发',
            desc: '两段式暂离，回来带一点松弛状态',
            checked: config.showerEnabled !== false,
            onChange: () => save({ showerEnabled: !(config.showerEnabled !== false) }, 'shower'),
          }),
          h(Toggle, {
            label: '28 天生理周期',
            desc: '经期 / 卵泡 / 排卵 / PMS，前两天的痛感与怕冷',
            checked: config.periodEnabled !== false,
            onChange: () => save({ periodEnabled: !(config.periodEnabled !== false) }, 'period'),
          }),
          h(Toggle, {
            label: '饿了主动讨食',
            desc: '配额吃光还饿时，主动来找你撒娇（每天最多 2 次）',
            checked: config.hungerNudge !== false,
            onChange: () => save({ hungerNudge: !(config.hungerNudge !== false) }, 'hungerNudge'),
          }),
          h(Toggle, {
            label: '经期难受主动求哄',
            desc: '前两天难受时主动来找你（每天最多 1~2 次）',
            checked: config.periodNudge !== false,
            onChange: () => save({ periodNudge: !(config.periodNudge !== false) }, 'periodNudge'),
          }),
          h(Toggle, {
            label: '午后小睡',
            desc: '13:10–14:00 精力低且没人聊时睡约 35 分钟',
            checked: config.napEnabled !== false,
            onChange: () => save({ napEnabled: !(config.napEnabled !== false) }, 'nap'),
          }),
          h(Toggle, {
            label: '对话理解（后台模型）',
            desc: '每轮结束后让模型读一遍「你说了什么 + 她怎么回的」，微调精力/饥饿/亲密度，并给小状况和经历找线索',
            checked: config.judgeEnabled !== false,
            onChange: () => save({ judgeEnabled: !(config.judgeEnabled !== false) }, 'judge'),
          }),
          h(Toggle, {
            label: '闲时主动开口',
            desc: '没人聊的时候隔一阵给你一次开口机会，提示词会带上身体状态（原来的「主动对话」已并进来）',
            checked: config.proactiveEnabled !== false,
            onChange: () => save({ proactiveEnabled: !(config.proactiveEnabled !== false) }, 'proactive'),
          }),
          h(Toggle, {
            label: '心情（内置）',
            desc: '投喂/照顾/被半夜叫醒/出门回来会推动心情，闲着时按 12 小时半衰期回落到 70',
            checked: config.moodEnabled !== false && config.moodLink !== false,
            onChange: () => save({ moodEnabled: !(config.moodEnabled !== false && config.moodLink !== false) }, 'moodEnabled'),
          }),
          h(Toggle, {
            label: '闷了自己出门',
            desc: '家里蹲久了会自己溜出去，回来跟你讲见闻（白天才出门）',
            checked: config.autoOuting !== false,
            onChange: () => save({ autoOuting: !(config.autoOuting !== false) }, 'autoOuting'),
          }),
          h(Toggle, {
            label: '闲时自己按配额吃饭',
            desc: '关掉后即使日常模式也不自己吃，只能你投喂或批准',
            checked: config.autoMeal !== false,
            onChange: () => save({ autoMeal: !(config.autoMeal !== false) }, 'autoMeal'),
          }),
        ),

        // ── 其他设置 ──────────────────────────────────────────
        h(
          'div',
          { 'data-rl-sec': '' },
          h('div', { 'data-rl-h': '' }, '其他设置'),
          h('div', { 'data-rl-row': '' },
            h('span', { 'data-rl-label': '', 'data-rl-grow': '' }, '生活自主模式'),
            h('select', {
              value: config.autonomyMode || 'daily',
              onChange: (event) => save({ autonomyMode: event.target.value }, 'autonomy'),
            },
              h('option', { value: 'daily' }, '日常自主（闲时自理、聊时请示）'),
              h('option', { value: 'passive' }, '被动听令（全程等你批准）'),
            ),
          ),
          h(TimeField, { label: '入睡时间', value: config.sleepAt || '23:30', onCommit: (value) => save({ sleepAt: value }, 'sleepAt') }),
          h(TimeField, { label: '起床时间', value: config.wakeAt || '07:45', onCommit: (value) => save({ wakeAt: value }, 'wakeAt') }),
          h(TimeField, { label: '晚间洗澡时间', value: config.showerAt || '21:30', onCommit: (value) => save({ showerAt: value }, 'showerAt') }),
          h('div', { 'data-rl-row': '' },
            h('span', { 'data-rl-label': '', 'data-rl-grow': '' }, '三餐时间（逗号分隔）'),
            h('input', {
              'data-rl-input': '',
              defaultValue: config.mealTimes || '08:00, 12:15, 18:30',
              onBlur: (event) => save({ mealTimes: event.target.value }, 'mealTimes'),
            }),
          ),
          h(NumField, { label: '每天自理正餐配额', value: config.dailyMealQuota, min: 0, max: 10, onCommit: (value) => save({ dailyMealQuota: value }, 'quota') }),
          h(NumField, { label: '每轮私聊消耗饱食度', value: config.chatHungerCost, min: 0, max: 15, step: 0.1, onCommit: (value) => save({ chatHungerCost: value }, 'cost') }),
          h(NumField, { label: '热聊保护（分钟）', value: config.chatIdleMinutes, min: 3, max: 120, onCommit: (value) => save({ chatIdleMinutes: value }, 'idle') }),
          h(NumField, { label: '连发几条强制叫醒', value: config.forceReplyCount, min: 1, max: 20, onCommit: (value) => save({ forceReplyCount: value }, 'force') }),
          h(NumField, { label: '心跳间隔（秒）', value: config.heartbeatSec, min: 5, max: 300, onCommit: (value) => save({ heartbeatSec: value }, 'heartbeat') }),
          h('div', { 'data-rl-row': '' },
            h('span', { 'data-rl-label': '', 'data-rl-grow': '' }, '主动开口频率'),
            h('select', {
              value: config.proactivePreset || 'occasional',
              onChange: (event) => save({ proactivePreset: event.target.value }, 'preset'),
            },
              h('option', { value: 'quiet' }, '安静（60–150 分钟一次）'),
              h('option', { value: 'occasional' }, '偶尔（20–50 分钟，默认）'),
              h('option', { value: 'often' }, '常常（8–20 分钟）'),
              h('option', { value: 'chatty' }, '话多（3–8 分钟）'),
            ),
          ),
          h(NumField, { label: '沉默多久才开口（分钟）', value: config.proactiveMinIdleMinutes, min: 3, max: 240, onCommit: (value) => save({ proactiveMinIdleMinutes: value }, 'proactiveIdle') }),
          h(NumField, { label: '主动开口每天最多几次', value: config.proactiveMaxPerDay, min: 1, max: 30, onCommit: (value) => save({ proactiveMaxPerDay: value }, 'proactiveCap') }),
          h(NumField, { label: '对话理解每天最多几次', value: config.judgeMaxPerDay, min: 1, max: 200, onCommit: (value) => save({ judgeMaxPerDay: value }, 'judgeCap') }),
          h(TimeField, { label: '安静时段开始', value: config.proactiveQuietStart || '23:00', onCommit: (value) => save({ proactiveQuietStart: value }, 'quietStart') }),
          h(TimeField, { label: '安静时段结束', value: config.proactiveQuietEnd || '08:00', onCommit: (value) => save({ proactiveQuietEnd: value }, 'quietEnd') }),
          h('div', { 'data-rl-row': '' },
            h('span', { 'data-rl-label': '', 'data-rl-grow': '' }, '经期体感强度'),
            h('select', {
              value: config.periodSeverity || 'heavy',
              onChange: (event) => save({ periodSeverity: event.target.value }, 'severity'),
            },
              h('option', { value: 'heavy' }, 'heavy：前两天明显（推荐）'),
              h('option', { value: 'mild' }, 'mild：轻微乏力怕凉'),
              h('option', { value: 'intense' }, 'intense：重度痛经'),
            ),
          ),
          h(NumField, { label: '周期天数', value: config.cycleLength, min: 21, max: 38, onCommit: (value) => save({ cycleLength: value }, 'cycleLength') }),
          h(NumField, { label: '经期持续天数', value: config.periodDays, min: 3, max: 8, onCommit: (value) => save({ periodDays: value }, 'periodDays') }),
          h('div', { 'data-rl-row': '' },
            h('span', { 'data-rl-label': '', 'data-rl-grow': '' }, '最近一次经期第 1 天'),
            h('input', {
              'data-rl-input': '',
              type: 'date',
              value: config.cycleAnchor || '',
              onChange: (event) => save({ cycleAnchor: event.target.value }, 'anchor'),
            }),
          ),
          h('div', { 'data-rl-note': '' }, '留空 = 用模块内部记的日期。配置文件在 ' + (state.dataDir || '') + '/config.json，手改也会生效。'),
        ),

        h('div', { 'data-rl-msg': '' }, notice || (error ? '出错了：' + error : '')),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const style = document.createElement('style')
        style.setAttribute('data-plugin-css', 'dsh-real-life')
        style.textContent = CSS
        document.head.appendChild(style)
        ctx.effect(() => () => style.remove(), 'dsh-real-life: 设置页样式')

        const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : undefined) || ctx.slots
        if (!slots) return
        slots.inject('settings.section', () =>
          slots.register(
            { name: 'settings.section', id: 'real-life', order: 46, label: '生理模块' },
            () => h(Panel),
          ),
        )

        // ── 聊天框控制台（挂在输入框右侧）：状态看板 + 醒睡 + 出门 + 投喂 + 杂项 ──
        const CONSOLE_CSS = `
[data-rlc-dock]{display:flex;align-items:center;gap:6px;}
[data-rlc-btn]{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:8px;border:1px solid rgba(127,127,127,.28);background:rgba(127,127,127,.08);color:inherit;font-size:12px;line-height:1;cursor:pointer;white-space:nowrap;}
[data-rlc-btn]:hover{background:rgba(127,127,127,.16);}
[data-rlc-btn][data-on]{border-color:rgba(90,150,255,.55);background:rgba(90,150,255,.14);}
[data-rlc-dot]{width:7px;height:7px;border-radius:50%;background:#8a8a8a;flex:none;}
[data-rlc-dot][data-tone=awake]{background:#3fb950;}
[data-rlc-dot][data-tone=away]{background:#d99a2b;}
[data-rlc-dot][data-tone=asleep]{background:#6f7bd6;}
[data-rlc-layer]{position:fixed;inset:0;z-index:2147483000;}
[data-rlc-mask]{position:absolute;inset:0;background:rgba(0,0,0,.28);}
[data-rlc-panel]{position:absolute;right:16px;bottom:16px;width:min(420px,calc(100vw - 32px));max-height:min(78vh,720px);overflow:auto;border-radius:14px;border:1px solid rgba(127,127,127,.28);background:var(--dsh-surface,#fff);color:inherit;box-shadow:0 16px 48px rgba(0,0,0,.28);padding:14px 16px 18px;display:flex;flex-direction:column;gap:12px;color-scheme:light dark;}
@media (prefers-color-scheme:dark){[data-rlc-panel]{background:#1f2126;}}
[data-rlc-head]{display:flex;align-items:center;gap:8px;}
[data-rlc-title]{font-size:14px;font-weight:650;}
[data-rlc-x]{width:26px;height:26px;border-radius:7px;border:1px solid rgba(127,127,127,.25);background:transparent;color:inherit;cursor:pointer;font-size:15px;line-height:1;}
[data-rlc-refresh]{margin-left:auto;height:24px;padding:0 9px;border-radius:7px;border:1px solid rgba(127,127,127,.25);background:rgba(127,127,127,.08);color:inherit;cursor:pointer;font-size:11px;line-height:1;white-space:nowrap;}
[data-rlc-refresh]:hover{background:rgba(127,127,127,.18);}
[data-rlc-refresh][disabled]{opacity:.5;cursor:default;}
[data-rlc-sec]{display:flex;flex-direction:column;gap:7px;}
[data-rlc-h]{font-size:12px;font-weight:600;opacity:.7;letter-spacing:.02em;padding-top:8px;border-top:1px solid rgba(127,127,127,.16);}
[data-rlc-grid]{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:7px;}
[data-rlc-cell]{display:flex;flex-direction:column;gap:2px;padding:8px 9px;border-radius:9px;background:rgba(127,127,127,.07);}
[data-rlc-k]{font-size:10px;opacity:.62;}
[data-rlc-v]{font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;}
[data-rlc-row]{display:flex;flex-wrap:wrap;gap:6px;}
[data-rlc-act]{padding:6px 11px;border-radius:8px;border:1px solid rgba(127,127,127,.28);background:rgba(127,127,127,.08);color:inherit;font-size:12px;cursor:pointer;}
[data-rlc-act]:hover{background:rgba(127,127,127,.18);}
[data-rlc-act][disabled]{opacity:.45;cursor:default;}
[data-rlc-quirks]{align-items:center;}
[data-rlc-tag]{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 4px 0 8px;border-radius:6px;background:rgba(217,154,43,.16);border:1px solid rgba(217,154,43,.4);font-size:11px;white-space:nowrap;}
[data-rlc-tagx]{width:16px;height:16px;padding:0;border:none;border-radius:4px;background:transparent;color:inherit;cursor:pointer;font-size:12px;line-height:1;opacity:.65;}
[data-rlc-tagx]:hover{opacity:1;background:rgba(0,0,0,.12);}
[data-rlc-tagx][disabled]{opacity:.3;cursor:default;}
[data-rlc-msg]{font-size:12px;line-height:1.5;padding:8px 10px;border-radius:8px;background:rgba(90,150,255,.12);border:1px solid rgba(90,150,255,.3);}
[data-rlc-msg][data-err]{background:rgba(220,80,80,.12);border-color:rgba(220,80,80,.35);}
[data-rlc-dim]{font-size:11px;opacity:.58;line-height:1.5;}
[data-rlc-input]{flex:1 1 120px;min-width:90px;height:28px;padding:0 9px;border-radius:8px;border:1px solid rgba(127,127,127,.3);background:rgba(127,127,127,.06);color:inherit;font-size:12px;outline:none;}
[data-rlc-input]:focus{border-color:rgba(90,150,255,.6);background:rgba(90,150,255,.08);}
[data-rlc-select]{height:28px;padding:0 6px;border-radius:8px;border:1px solid rgba(127,127,127,.3);background:rgba(127,127,127,.06);color:inherit;font-size:12px;outline:none;}
`
        async function call(path, body) {
              try {
                const res = await fetch(API + path, body === undefined
                  ? { credentials: 'same-origin' }
                  : {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(body),
                  })
                if (!res.ok) return { ok: false, message: 'HTTP ' + res.status }
                return await res.json()
              }
              catch (error) {
                return { ok: false, message: String(error && error.message ? error.message : error) }
              }
            }
        const MODE = { awake: '醒着', away: '暂离中', asleep: '睡觉中' }
        const MODE_TONE = { awake: 'awake', away: 'away', asleep: 'asleep' }
        const PHASE = { menstrual: '经期', follicular: '卵泡期', ovulation: '排卵期', pms: 'PMS' }
        function num(v, dflt) {
              return typeof v === 'number' && Number.isFinite(v) ? v : (dflt === undefined ? 0 : dflt)
            }
        /** 分钟数 → 中文时长。null/负数返回「—」。 */
    function dur(min) {
      if (min === null || min === undefined || !Number.isFinite(min)) return '—'
      const m = Math.max(0, Math.round(min))
      if (m < 1) return '马上'
      if (m < 60) return m + ' 分'
      const hh = Math.floor(m / 60)
      const mm = m % 60
      return mm === 0 ? hh + ' 小时' : hh + ' 小时 ' + mm + ' 分'
    }

    function Cell(props) {
              return h('div', { 'data-rlc-cell': '' },
                h('span', { 'data-rlc-k': '' }, props.k),
                h('span', { 'data-rlc-v': '' }, props.v),
              )
            }
        function ConsolePanel(props) {
      const currentSessionId = String((props && props.sessionId) || '')
      const [open, setOpen] = React.useState(false)
      const [state, setState] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [msg, setMsg] = React.useState(null)
      const [err, setErr] = React.useState(false)
      const [customFood, setCustomFood] = React.useState('')
      const [customTemp, setCustomTemp] = React.useState('normal')
      const [customPortion, setCustomPortion] = React.useState('full')
      const [newPlant, setNewPlant] = React.useState('')
      const [newPet, setNewPet] = React.useState('')
      const [customCare, setCustomCare] = React.useState('')
      const [customPlace, setCustomPlace] = React.useState('')
      const [refreshing, setRefreshing] = React.useState(false)

      const load = React.useCallback(async () => {
        const r = await call('/state')
        if (r && r.ok !== false) setState(r)
      }, [])

      /** 手动刷新：拉一次最新状态，期间按钮禁用并显示「刷新中」。 */
      const refreshNow = React.useCallback(async () => {
        if (refreshing) return
        setRefreshing(true)
        try {
          await load()
        } finally {
          setRefreshing(false)
        }
      }, [refreshing, load])

      // 挂载时先拉一次（决定按钮是否属于当前会话），之后开着面板才轮询。
      React.useEffect(() => {
        void load()
      }, [load])

      // 打开状态下每 8 秒刷新，看板才跟得上（睡觉/出门会自己变）。
      React.useEffect(() => {
        if (!open) return undefined
        const t = setInterval(() => { void load() }, 8000)
        return () => clearInterval(t)
      }, [open, load])

      // 关掉面板后清理提示，下次打开是干净的。
      React.useEffect(() => {
        if (!open) { setMsg(null); setErr(false) }
      }, [open])

      const run = React.useCallback(async (body, label) => {
        if (busy) return
        setBusy(true)
        const r = await call('/action', body)
        setBusy(false)
        const text = r && r.message ? r.message : (r && r.ok === false ? (label + '没成功') : (label + ' 已执行'))
        setMsg(text)
        setErr(Boolean(r && r.ok === false))
        if (r && r.state) setState(r.state)
        else void load()
      }, [busy, load])

      /** 自定义食物：走同一个 feed 接口，item 用输入框里的名字。 */
      const submitCustomFood = React.useCallback(() => {
        const item = customFood.trim()
        if (item === '' || busy) return
        void run({ action: 'feed', item, temp: customTemp, portion: customPortion }, '喂' + item)
        setCustomFood('')
      }, [customFood, customTemp, customPortion, busy, run])

      /** 自定义照顾：method 原样交给引擎，匹配不到预设就按文字当标签、
       *  用一套中性的缓解值（引擎自己会兜底成 custom-care）。 */
      const submitCustomCare = React.useCallback(() => {
        const method = customCare.trim()
        if (method === '' || busy) return
        void run({ action: 'care', method }, method)
        setCustomCare('')
      }, [customCare, busy, run])

      /** 自定义地点：只给地名，见闻全部交给模型现编。 */
      const submitPlace = React.useCallback(() => {
        const place = customPlace.trim()
        if (place === '' || busy) return
        void run({ action: 'scenario', preset: '出门', place }, '让她去' + place)
        setCustomPlace('')
      }, [customPlace, busy, run])

      /** 新种一株植物。名字只是标签。 */
      const submitPlant = React.useCallback(() => {
        const name = newPlant.trim()
        if (name === '' || busy) return
        void run({ action: 'plant', op: 'add', newName: name }, '种下' + name)
        setNewPlant('')
      }, [newPlant, busy, run])

      /** 领养一只宠物。名字只是标签。 */
      const submitPet = React.useCallback(() => {
        const name = newPet.trim()
        if (name === '' || busy) return
        void run({ action: 'pet', op: 'adopt', newName: name }, '领养' + name)
        setNewPet('')
      }, [newPet, busy, run])


      const snap = state && state.snapshot ? state.snapshot : null
      const mode = snap && snap.mode ? snap.mode : 'awake'
      const cycle = snap && snap.cycle ? snap.cycle : {}
      const outing = snap && snap.outing ? snap.outing : {}
      const isOut = Boolean(outing && (outing.outside === true || outing.state === 'outside' || outing.active === true))
/** 移走第一株植物（问一句，避免误删）。 */
      const confirmRemovePlant = React.useCallback(() => {
        if (busy) return
        const first = snap && snap.life && snap.life.plants && snap.life.plants.items[0]
        if (!first) return
        if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm('把「' + first.name + '」移走？')) return
        }
        void run({ action: 'plant', op: 'remove', name: first.name }, '移走' + first.name)
      }, [busy, run, snap])

      const asleep = mode === 'asleep'
      const t = snap && snap.timers ? snap.timers : null

      const dock = h('div', { 'data-rlc-dock': '' },
        h('button', {
      'data-rlc-btn': '',
      'data-on': open ? '' : undefined,
      onClick: () => setOpen(v => !v),
      title: '生理 / 生活控制台',
        },
      h('span', { 'data-rlc-dot': '', 'data-tone': MODE_TONE[mode] || 'awake' }),
      '鱼丸 ' + (MODE[mode] || mode) + (isOut ? '·在外面' : ''),
        ),
      )

      // 只在那一条绑定的会话里出现。没绑定（targetSession 为空）= 全局模式，
      // 各处都显示；绑定了就只认那一条，其他会话和新建会话一律不渲染。
      const bound = state && state.targetSession ? String(state.targetSession) : ''
      if (bound && currentSessionId && currentSessionId !== bound) {
        return null
      }

      if (!open) return dock

      const board = h('div', { 'data-rlc-sec': '' },
        h('div', { 'data-rlc-h': '' }, '状态看板'),
        h('div', { 'data-rlc-grid': '' },
      h(Cell, { k: '状态', v: MODE[mode] || mode }),
      h(Cell, { k: '精力', v: num(snap && snap.energy) }),
      h(Cell, { k: '饥饿', v: (snap && snap.hungerLabel) || num(snap && snap.hunger) }),
      h(Cell, { k: '憋尿', v: num(snap && snap.bladder) }),
      h(Cell, { k: '心情', v: num(snap && snap.mood && (snap.mood.value != null ? snap.mood.value : snap.mood.score)) }),
      h(Cell, { k: '闷', v: num(snap && snap.boredom) }),
      h(Cell, { k: '周期', v: (PHASE[cycle.phase] || cycle.phase || '—') + (cycle.day ? ' D' + cycle.day : '') }),
      h(Cell, { k: '位置', v: (t && t.where) || (isOut ? '在外面' : '在家') }),
      h(Cell, { k: '还有多久睡', v: dur(t && t.toSleepMin) }),
      h(Cell, { k: '还有多久醒', v: dur(t && t.toWakeMin) }),
      h(Cell, { k: '还有多久回家', v: dur(t && t.toHomeMin) }),
        ),
        (() => {
          // quirks 是对象数组 [{kind,label,relief}]，不能直接 join。
          const list = Array.isArray(snap && snap.quirks)
            ? snap.quirks
            : (snap && snap.quirks && Array.isArray(snap.quirks.summary) ? snap.quirks.summary : [])
          if (list.length === 0) return null
          const items = list
            .map((q) => (q && typeof q === 'object' ? { kind: q.kind || '', label: q.label || q.kind || '' } : { kind: String(q), label: String(q) }))
            .filter((q) => q.label !== '')
          if (items.length === 0) return null
          return h('div', { 'data-rlc-row': '', 'data-rlc-quirks': '' },
            h('span', { 'data-rlc-dim': '' }, '小状况：'),
            ...items.map((q) =>
              h('span', { key: q.kind + q.label, 'data-rlc-tag': '', title: '点 × 手动清掉这个状况' },
                q.label,
                q.kind
                  ? h('button', {
                    'data-rlc-tagx': '',
                    disabled: busy,
                    onClick: () => run({ action: 'quirk', op: 'clear', kind: q.kind }, '清掉' + q.label),
                    title: '清掉「' + q.label + '」',
                  }, '×')
                  : null,
              )),
            items.length > 1
              ? h('button', {
                'data-rlc-act': '',
                disabled: busy,
                onClick: () => run({ action: 'quirk', op: 'clear', kind: 'all' }, '全部清掉'),
                title: '一次清掉全部小状况',
              }, '全清')
              : null,
          )
        })(),
      )

      const wake = h('div', { 'data-rlc-sec': '' },
        h('div', { 'data-rlc-h': '' }, '醒 / 睡'),
        h('div', { 'data-rlc-row': '' },
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'reset' }, '叫醒') }, '叫醒（醒着）'),
      h('button', { 'data-rlc-act': '', disabled: busy || asleep, onClick: () => run({ action: 'scenario', preset: 'light-sleep' }, '哄睡') }, '哄睡（浅睡）'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'deep-sleep' }, '设深睡') }, '深睡'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'rem-dream' }, '设做梦') }, '做梦'),
        ),
      )

      const going = h('div', { 'data-rlc-sec': '' },
        h('div', { 'data-rlc-h': '' }, '出门 / 在家'),
        h('div', { 'data-rlc-row': '' },
      h('button', { 'data-rlc-act': '', disabled: busy || isOut, onClick: () => run({ action: 'scenario', preset: '出门' }, '让她出门') }, '让她出去'),
      h('button', { 'data-rlc-act': '', disabled: busy || !isOut, onClick: () => run({ action: 'scenario', preset: '回家' }, '叫她回家') }, '叫她回来'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: '闷' }, '触发闷') }, '让她闷'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'settle' }, '结算') }, '立即结算回来'),
        ),
        h('div', { 'data-rlc-row': '' },
          h('input', {
            'data-rlc-input': '',
            value: customPlace,
            placeholder: '自定义地点，比如「海边」',
            maxLength: 20,
            onChange: (e) => setCustomPlace(e.target.value),
            onKeyDown: (e) => { if (e.key === 'Enter') submitPlace() },
          }),
          h('button', {
            'data-rlc-act': '',
            disabled: busy || isOut || customPlace.trim() === '',
            onClick: () => submitPlace(),
            title: isOut ? '她已经在外面了' : '让她去这个地点',
          }, '去这儿'),
        ),
      )

      const feed = h('div', { 'data-rlc-sec': '' },
        h('div', { 'data-rlc-h': '' }, '投喂'),
        h('div', { 'data-rlc-row': '' },
      ['小蛋糕', '热红糖姜茶', '面包', '西瓜', '冰可乐'].map(item =>
        h('button', {
          'data-rlc-act': '',
          disabled: busy,
          key: item,
          onClick: () => run({ action: 'feed', item }, '喂' + item),
        }, item)),
        ),
        h('div', { 'data-rlc-row': '' },
      h('input', {
        'data-rlc-input': '',
        value: customFood,
        placeholder: '自定义食物，比如「草莓奶油蛋糕」',
        maxLength: 40,
        onChange: (e) => setCustomFood(e.target.value),
        onKeyDown: (e) => {
          if (e.key === 'Enter') submitCustomFood()
        },
      }),
      h('select', {
        'data-rlc-select': '',
        value: customTemp,
        onChange: (e) => setCustomTemp(e.target.value),
        title: '凉热',
      },
        h('option', { value: 'normal' }, '常温'),
        h('option', { value: 'warm' }, '热的'),
        h('option', { value: 'cold' }, '冰的'),
      ),
      h('select', {
        'data-rlc-select': '',
        value: customPortion,
        onChange: (e) => setCustomPortion(e.target.value),
        title: '份量',
      },
        h('option', { value: 'small' }, '一小口'),
        h('option', { value: 'half' }, '半份'),
        h('option', { value: 'full' }, '一份'),
        h('option', { value: 'feast' }, '管饱'),
      ),
      h('button', {
        'data-rlc-act': '',
        disabled: busy || customFood.trim() === '',
        onClick: () => submitCustomFood(),
      }, '喂'),
        ),
        h('div', { 'data-rlc-row': '' },
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'care', method: '揉肚子抱抱' }, '揉肚子') }, '揉肚子'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'care', method: '暖宝宝' }, '贴暖宝宝') }, '贴暖宝宝'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'care', method: '抱抱' }, '抱抱') }, '抱抱'),
        ),
        h('div', { 'data-rlc-row': '' },
          h('input', {
            'data-rlc-input': '',
            value: customCare,
            placeholder: '自定义照顾，比如「给你揉揉太阳穴」',
            maxLength: 40,
            onChange: (e) => setCustomCare(e.target.value),
            onKeyDown: (e) => { if (e.key === 'Enter') submitCustomCare() },
          }),
          h('button', {
            'data-rlc-act': '',
            disabled: busy || customCare.trim() === '',
            onClick: () => submitCustomCare(),
          }, '照顾'),
        ),
      )

      // ── 植物（所有植物一套逻辑，名字只是标签）────────────────────
      const plantSnap = snap && snap.life && snap.life.plants ? snap.life.plants : null
      const plantsBlock = h('div', { 'data-rlc-sec': '' },
        h('div', { 'data-rlc-h': '' }, '植物'),
        plantSnap && plantSnap.count > 0
      ? h('div', { 'data-rlc-grid': '' },
        plantSnap.items.map(p =>
      h(Cell, {
        key: p.id,
        k: p.name + '·' + p.stage,
        v: '水' + p.water + ' 肥' + p.nutrient + ' 健' + p.health,
      })))
      : h('div', { 'data-rlc-dim': '' }, '窗台上还没有植物。'),
        h('div', { 'data-rlc-row': '' },
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'plant', op: 'water' }, '浇水') }, '浇水'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'plant', op: 'feed' }, '施肥') }, '施肥'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'plant', op: 'sun' }, '晒太阳') }, '晒太阳'),
        ),
        h('div', { 'data-rlc-row': '' },
      h('input', {
        'data-rlc-input': '',
        value: newPlant,
        placeholder: '再种一株，起个名字（比如 绿萝）',
        maxLength: 20,
        onChange: (e) => setNewPlant(e.target.value),
        onKeyDown: (e) => { if (e.key === 'Enter') submitPlant() },
      }),
      h('button', { 'data-rlc-act': '', disabled: busy || newPlant.trim() === '', onClick: () => submitPlant() }, '种下'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => confirmRemovePlant() }, '移走'),
        ),
      )

      // ── 宠物（所有宠物一套逻辑，名字只是标签）────────────────────
      const petSnap = snap && snap.life && snap.life.pets ? snap.life.pets : null
      const petsBlock = h('div', { 'data-rlc-sec': '' },
        h('div', { 'data-rlc-h': '' }, '宠物'),
        petSnap && petSnap.count > 0
      ? h('div', { 'data-rlc-grid': '' },
        petSnap.items.map(p =>
      h(Cell, {
        key: p.id,
        k: p.name + '·' + p.moodWord,
        v: '饿' + p.hunger + ' 精' + p.energy + ' 洁' + p.clean,
      })))
      : h('div', { 'data-rlc-dim': '' }, '家里还没有宠物，可以领养一只。'),
        h('div', { 'data-rlc-row': '' },
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'pet', op: 'feed' }, '喂宠物') }, '喂食'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'pet', op: 'walk' }, '带出门遛') }, '带出去遛'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'pet', op: 'play' }, '陪玩') }, '陪它玩'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'pet', op: 'clean' }, '洗澡') }, '洗澡'),
        ),
        h('div', { 'data-rlc-row': '' },
      h('input', {
        'data-rlc-input': '',
        value: newPet,
        placeholder: '领养一只，起个名字（比如 小满）',
        maxLength: 20,
        onChange: (e) => setNewPet(e.target.value),
        onKeyDown: (e) => { if (e.key === 'Enter') submitPet() },
      }),
      h('button', { 'data-rlc-act': '', disabled: busy || newPet.trim() === '', onClick: () => submitPet() }, '领养'),
        ),
      )

      const misc = h('div', { 'data-rlc-sec': '' },
        h('div', { 'data-rlc-h': '' }, '其他杂项'),
        h('div', { 'data-rlc-row': '' },
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'shower' }, '洗澡') }, '去洗澡'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'hair' }, '吹头发') }, '吹头发'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'pee' }, '去厕所') }, '去厕所'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'poop' }, '去大号') }, '大号'),
      h('button', { 'data-rlc-act': '', disabled: busy, onClick: () => run({ action: 'scenario', preset: 'starving' }, '设饿') }, '饿到不行'),
        ),
      )

      return h(React.Fragment, null,
        dock,
        h('div', { 'data-rlc-layer': '' },
      h('div', { 'data-rlc-mask': '', onClick: () => setOpen(false) }),
      h('div', { 'data-rlc-panel': '', role: 'dialog', 'aria-label': '鱼丸控制台' },
        h('div', { 'data-rlc-head': '' },
          h('span', { 'data-rlc-title': '' }, '鱼丸控制台'),
          h('span', { 'data-rlc-dim': '' }, state ? new Date(state.at || Date.now()).toLocaleTimeString() : ''),
          h('button', {
            'data-rlc-refresh': '',
            disabled: refreshing,
            onClick: () => { void refreshNow() },
            title: '重新读一次状态',
          }, refreshing ? '刷新中…' : '刷新'),
          h('button', { 'data-rlc-x': '', onClick: () => setOpen(false), title: '关闭' }, '×'),
        ),
        msg ? h('div', { 'data-rlc-msg': '', 'data-err': err ? '' : undefined }, msg) : null,
        snap ? board : h('div', { 'data-rlc-dim': '' }, '正在读状态…'),
        wake, going, feed, plantsBlock, petsBlock, misc,
        h('div', { 'data-rlc-dim': '' }, '面板每 8 秒自动刷新。指令会真的改变她的状态，并让她在对话里回应一句。'),
      ),
        ),
      )
        }

        const consoleStyle = document.createElement('style')
        consoleStyle.setAttribute('data-plugin-css', 'dsh-real-life-console')
        consoleStyle.textContent = CONSOLE_CSS
        document.head.appendChild(consoleStyle)
        ctx.effect(() => () => consoleStyle.remove(), 'dsh-real-life: 控制台样式')

        slots.inject('conversation.input.right', () =>
      slots.register(
        {
      name: 'conversation.input.right',
      id: 'real-life-console',
      order: 20,
      // 宿主把当前会话 id 传进来，组件据此决定显示不显示。
      inject: (sessionId) => ({ sessionId: String(sessionId || '') }),
        },
        (props) => h(ConsolePanel, props),
      ),
        )
      },
    }
  },
})