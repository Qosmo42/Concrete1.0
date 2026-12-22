const $ = (selector) => document.querySelector(selector)
const suggestions = [
  '企业版多少钱？支持私有化部署吗？',
  '年付订单超过 7 天还能退款吗？',
  '实施周期多久？包含培训吗？',
  '审计日志保存多久？',
]

let state = null
let busy = false

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function toast(message) {
  const el = $('#toast')
  el.textContent = message
  el.classList.add('show')
  clearTimeout(el._timer)
  el._timer = setTimeout(() => el.classList.remove('show'), 2200)
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers ?? {}) },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `请求失败（${response.status}）`)
  return data
}

function setBusy(value) {
  busy = value
  $('#send').disabled = value
  $('#question').disabled = value
}

function renderState() {
  if (!state) return
  $('#stats').textContent = `${state.stats.documents} 篇文档 · ${state.stats.chunks} 个片段`
  const vectorLabel = state.vectorReady
    ? '向量检索：就绪'
    : state.vectorDisabled
      ? '向量检索：已关闭'
      : '向量检索：仅关键词'
  $('#vector-chip').textContent = vectorLabel
  $('#model-chip').textContent = state.llm.configured ? `${state.llm.model}` : `${state.llm.model} · 仅检索`
  $('#model-chip').title = state.llm.configured ? '已配置模型 API Key' : '未配置 LLM_API_KEY，仅展示检索结果'

  const list = $('#doc-list')
  if (!state.documents.length) {
    list.innerHTML = '<div class="empty-trace">还没有文档。点击下方按钮导入 TXT / Markdown / PDF。</div>'
    return
  }
  list.innerHTML = state.documents
    .map((doc) => {
      const ext = doc.name.toLowerCase().split('.').pop()
      const label = ext === 'pdf' ? 'PDF' : ext === 'md' ? 'MD' : 'TXT'
      return `<div class="doc">
        <span class="doc-icon">${label}</span>
        <div class="doc-body">
          <div class="doc-name" title="${esc(doc.name)}">${esc(doc.name)}</div>
          <div class="doc-meta">${doc.chunks} 个片段</div>
        </div>
        <button class="doc-del" type="button" data-id="${doc.id}" title="删除文档" aria-label="删除 ${esc(doc.name)}">×</button>
      </div>`
    })
    .join('')
}

async function refreshState() {
  state = await api('/api/state')
  renderState()
}

function inline(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[(\d+)\]/g, '<sup class="cite">[$1]</sup>')
}

function renderMarkdown(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  let html = ''
  let list = null
  const closeList = () => {
    if (list) {
      html += `</${list}>`
      list = null
    }
  }
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) {
      closeList()
      continue
    }
    if (/^#{1,6}\s+/.test(line)) {
      closeList()
      html += `<p><strong>${inline(line.replace(/^#{1,6}\s+/, ''))}</strong></p>`
    } else if (/^[-*]\s+/.test(line)) {
      if (list !== 'ul') {
        closeList()
        html += '<ul>'
        list = 'ul'
      }
      html += `<li>${inline(line.replace(/^[-*]\s+/, ''))}</li>`
    } else if (/^\d+[.)]\s+/.test(line)) {
      if (list !== 'ol') {
        closeList()
        html += '<ol>'
        list = 'ol'
      }
      html += `<li>${inline(line.replace(/^\d+[.)]\s+/, ''))}</li>`
    } else {
      closeList()
      html += `<p>${inline(line)}</p>`
    }
  }
  closeList()
  return html
}

function score(value, digits = 3) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—'
}

function traceRows(rows, kind) {
  if (!rows?.length) return '<div class="trace-note">没有命中</div>'
  return rows
    .slice(0, 3)
    .map((row, index) => {
      const value = kind === 'keyword' ? row.score : row.vectorScore
      return `<div class="trace-row">
        <span class="rank">${index + 1}</span>
        <span class="name" title="${esc(row.documentName)}">${esc(row.documentName)} · 片段 ${row.chunkIndex + 1}</span>
        <span class="score">${kind === 'keyword' ? 'trigram' : 'cos '}${kind === 'keyword' ? '' : score(value)}</span>
      </div>`
    })
    .join('')
}

function renderTrace(retrieval) {
  if (!retrieval) return
  const { matches = [], keywordCandidates = [], vectorCandidates = [], vectorEnabled, subQuestions = [] } = retrieval
  const splitStep = subQuestions.length > 1
    ? `<div class="trace-step">
        <div class="step-head"><span class="step-no">Q</span>问题拆分<b>${subQuestions.length} 个子问题</b></div>
        ${subQuestions.map((q, i) => `<div class="trace-row"><span class="rank">${i + 1}</span><span class="name">${esc(q)}</span></div>`).join('')}
      </div>`
    : ''
  const keywordStep = `<div class="trace-step">
    <div class="step-head"><span class="step-no">1</span>关键词召回<b>${retrieval.keywordCount ?? 0} 条</b></div>
    ${traceRows(keywordCandidates, 'keyword')}
  </div>`
  const vectorStep = `<div class="trace-step">
    <div class="step-head"><span class="step-no">2</span>向量召回<b>${retrieval.vectorCount ?? 0} 条</b></div>
    ${vectorEnabled ? traceRows(vectorCandidates, 'vector') : '<div class="trace-note">向量模型不可用，已降级为关键词检索</div>'}
  </div>`
  const fusedStep = `<div class="trace-step">
    <div class="step-head"><span class="step-no">3</span>RRF 融合${subQuestions.length > 1 ? ' + 子问题保底' : ''}<b>取前 ${matches.length} 条</b></div>
    ${matches
      .map(
        (m) => `<div class="trace-row">
          <span class="rank">${m.keywordRank ? `K${m.keywordRank}` : ''}${m.vectorRank ? ` V${m.vectorRank}` : ''}</span>
          <span class="name">${esc(m.documentName)} · 片段 ${m.chunkIndex + 1}</span>
          <span class="score">rrf ${score(m.rrf, 4)}</span>
        </div>`,
      )
      .join('')}
  </div>`
  $('#trace').innerHTML = splitStep + keywordStep + vectorStep + fusedStep
}

function renderSources(citations) {
  if (!citations?.length) return ''
  return `<div class="sources">${citations
    .map(
      (c) => `<details class="source-card">
        <summary><span class="source-index">${c.index}</span><span class="source-doc">${esc(c.documentName)}</span><span class="source-chunk">片段 ${c.chunkIndex + 1}</span></summary>
        <div class="source-body">${renderMarkdown(c.content)}</div>
      </details>`,
    )
    .join('')}</div>`
}

function assistantHtml(result) {
  const meta = result.mode === 'llm'
    ? `${esc(result.model || '')} · 引用 ${result.citations?.length ?? 0} 条`
    : result.mode === 'no-match'
      ? '未命中知识库'
      : '仅检索模式'
  const warning = result.warning ? `<div class="warning">${esc(result.warning)}</div>` : ''
  return `<div class="assistant-body">
    <div class="answer">${renderMarkdown(result.answer)}</div>
    <div class="answer-meta">${meta}</div>
    ${warning}
    ${renderSources(result.citations)}
  </div>`
}

function scrollChat() {
  const chat = $('#chat')
  chat.scrollTop = chat.scrollHeight
}

async function ask(question) {
  const q = String(question ?? '').trim()
  if (!q || busy) return
  if (!state) await refreshState()
  setBusy(true)
  $('#welcome')?.remove()
  const chat = $('#chat')
  chat.insertAdjacentHTML('beforeend', `<div class="msg msg-user"><div class="bubble">${esc(q)}</div></div>`)
  chat.insertAdjacentHTML(
    'beforeend',
    `<div class="msg msg-assistant" id="pending-msg">
      <div class="avatar">R</div>
      <div class="assistant-body"><div class="loading"><span class="dots"><i></i><i></i><i></i></span> 正在检索并生成…</div></div>
    </div>`,
  )
  scrollChat()
  try {
    const result = await api('/api/ask', { method: 'POST', body: JSON.stringify({ question: q }) })
    $('#pending-msg')?.remove()
    chat.insertAdjacentHTML('beforeend', `<div class="msg msg-assistant"><div class="avatar">R</div>${assistantHtml(result)}</div>`)
    renderTrace(result.retrieval)
    scrollChat()
  } catch (error) {
    $('#pending-msg')?.remove()
    chat.insertAdjacentHTML(
      'beforeend',
      `<div class="msg msg-assistant"><div class="avatar">R</div><div class="assistant-body"><div class="warning">请求失败：${esc(error.message)}</div></div></div>`,
    )
    toast('请求失败，请检查服务是否在运行')
  } finally {
    setBusy(false)
    $('#question')?.focus()
  }
}

function fileToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

async function uploadFiles(files) {
  for (const file of files) {
    try {
      toast(`正在导入 ${file.name}…`)
      const buffer = await file.arrayBuffer()
      const payload = /\.pdf$/i.test(file.name)
        ? { name: file.name, base64: fileToBase64(buffer) }
        : { name: file.name, text: new TextDecoder('utf-8').decode(buffer) }
      const result = await api('/api/docs', { method: 'POST', body: JSON.stringify(payload) })
      toast(`已导入 ${result.document.name}（${result.document.chunks} 个片段）`)
    } catch (error) {
      toast(`导入失败：${error.message}`)
    }
  }
  await refreshState()
}

function renderSuggestions() {
  $('#suggestions').innerHTML = suggestions
    .map((q) => `<button class="suggestion" type="button">${esc(q)}</button>`)
    .join('')
}

function resetView() {
  $('#chat').innerHTML = `
    <div id="welcome" class="welcome">
      <div class="welcome-orb">?</div>
      <h2>把文档放进来，<br />像问同事一样问它。</h2>
      <p>混合检索 + 引用溯源。没有命中的内容，它会说“不知道”。</p>
      <div id="suggestions" class="suggestions"></div>
    </div>`
  renderSuggestions()
  $('#trace').innerHTML = '<div class="empty-trace">提问后，这里会展示关键词召回、向量召回和 RRF 融合的结果。</div>'
}

function bind() {
  $('#ask-form').addEventListener('submit', (event) => {
    event.preventDefault()
    const value = $('#question').value
    $('#question').value = ''
    autoGrow()
    void ask(value)
  })
  $('#question').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      $('#ask-form').requestSubmit()
    }
  })
  $('#question').addEventListener('input', autoGrow)
  $('#chat').addEventListener('click', (event) => {
    const button = event.target.closest('.suggestion')
    if (button) void ask(button.textContent)
  })
  $('#doc-list').addEventListener('click', async (event) => {
    const button = event.target.closest('.doc-del')
    if (!button) return
    try {
      state = await api(`/api/docs/${button.dataset.id}`, { method: 'DELETE' })
      renderState()
      toast('已删除文档')
    } catch (error) {
      toast(error.message)
    }
  })
  $('#file-input').addEventListener('change', async (event) => {
    const files = [...event.target.files]
    event.target.value = ''
    if (files.length) await uploadFiles(files)
  })
  $('#reset').addEventListener('click', async () => {
    try {
      state = await api('/api/reset', { method: 'POST' })
      renderState()
      resetView()
      toast('已恢复示例知识库')
    } catch (error) {
      toast(error.message)
    }
  })
}

function autoGrow() {
  const el = $('#question')
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 110)}px`
}

async function init() {
  renderSuggestions()
  bind()
  try {
    await refreshState()
  } catch (error) {
    toast(`无法连接服务：${error.message}`)
  }
  $('#question').focus()
}

void init()
