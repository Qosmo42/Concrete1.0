/* AI 助农助手 —— 全局浮动聊天窗（打字机输出 + 轻量 Markdown 渲染） */
(function () {
  // 轻量 Markdown：先转义 HTML 再做安全的内联替换，防止注入
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function mdLite(src) {
    return esc(src)
      .replace(/```[a-zA-Z]*\n?/g, '')
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/`([^`\n]+?)`/g, '<code>$1</code>')
      .replace(/^#{1,6}\s*(.+)$/gm, '<b>$1</b>')
      .replace(/^\s*[•·]\s+/gm, '· ');
  }

  const WELCOME = '您好！我是 AI 助农助手 🌾\n关于农产品**定价**、**惠农政策**、**储存保鲜**、**销售渠道**等问题都可以问我，我还能看到系统当前的实时经营数据。';

  window.AiPanel = {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: `
    <div v-if="modelValue" class="ai-panel">
      <div class="head">
        <span style="font-size:20px;margin-right:8px">🤖</span>
        <span class="t">AI 助农助手</span>
        <span class="srv">{{ srv }}</span>
        <span class="x" title="清空对话" @click="clearChat">🗑</span>
        <span class="x" style="margin-left:10px" title="收起" @click="$emit('update:modelValue', false)">✕</span>
      </div>
      <div class="msgs" ref="msgs">
        <div v-for="(m, i) in msgs" :key="i" class="msg" :class="m.role === 'user' ? 'me' : 'ai'">
          <div class="bubble" v-html="render(m.content, m.role)"></div>
        </div>
        <div v-if="loading" class="msg ai"><div class="bubble">正在思考中…</div></div>
      </div>
      <div class="ai-quick">
        <span v-for="q in quicks" :key="q" @click="send(q)">{{ q }}</span>
      </div>
      <div class="input-row">
        <el-input v-model="input" placeholder="输入问题，回车发送" :disabled="loading || typing" @keyup.enter="send()"/>
        <el-button type="primary" :disabled="loading || typing" @click="send()">发送</el-button>
      </div>
    </div>`,
    data() {
      return {
        msgs: [{ role: 'assistant', content: WELCOME }],
        input: '', loading: false, typing: false, _timer: null,
        srv: '…',
        quicks: ['如何定价', '惠农政策', '储存保鲜', '拓宽销路']
      };
    },
    created() {
      App.get('/api/ai/status').then(r => {
        if (App.ok(r)) this.srv = r.data.configured ? (r.data.provider || '在线') : '离线演示';
      }).catch(() => { this.srv = '离线演示'; });
    },
    methods: {
      render(content, role) { return mdLite(content || ''); },
      send(text) {
        const q = (text || this.input).trim();
        if (!q || this.loading || this.typing) return;
        this.msgs.push({ role: 'user', content: q });
        this.input = '';
        this.loading = true;
        this.scroll();
        App.post('/api/ai/assistant', {
          messages: this.msgs.map(m => ({ role: m.role, content: m.content }))
        }).then(r => {
          this.loading = false;
          if (App.ok(r)) this.typeOut(r.data.reply);
          else {
            this.msgs.push({ role: 'assistant', content: r.msg || 'AI 调用失败' });
            this.scroll();
          }
        }).catch(() => {
          this.loading = false;
          this.msgs.push({ role: 'assistant', content: '网络异常，请稍后再试' });
          this.scroll();
        });
      },
      typeOut(full) {
        const m = Vue.reactive({ role: 'assistant', content: '' });
        this.msgs.push(m);
        this.typing = true;
        let i = 0;
        this._timer = setInterval(() => {
          i = Math.min(full.length, i + 2 + Math.floor(Math.random() * 2));
          m.content = full.slice(0, i);
          this.scroll();
          if (i >= full.length) {
            clearInterval(this._timer);
            this._timer = null;
            this.typing = false;
          }
        }, 18);
      },
      clearChat() {
        if (this._timer) { clearInterval(this._timer); this._timer = null; }
        this.typing = false;
        this.msgs = [{ role: 'assistant', content: WELCOME }];
      },
      scroll() {
        Vue.nextTick(() => {
          const el = this.$refs.msgs;
          if (el) el.scrollTop = el.scrollHeight;
        });
      }
    }
  };
})();
