/* 应用核心：请求封装 + 布局框架 + 页面注册 */
window.PAGES = [];
window.CURRENT_USER = null;  // 登录用户信息，页面组件用它做角色级显隐（后端仍强制鉴权）
window.App = (function () {
  const http = axios.create({ baseURL: '/', timeout: 60000 });
  http.interceptors.response.use(r => {
    if (r.data && r.data.code === 401 && location.pathname !== '/login') {
      location.href = '/login';
    }
    return r;
  }, () => {
    ElementPlus.ElMessage.error('网络请求失败，请稍后重试');
    return Promise.reject(new Error('network'));
  });
  const get = (url, params) => http.get(url, { params: params || {} }).then(r => r.data);
  const post = (url, data) => http.post(url, data || {}).then(r => r.data);
  const ok = d => !!(d && d.code === 0);
  const fmtMoney = n => '¥' + Number(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // 文件下载（CSV 导出 / 报告导出等）
  async function download(url, params, filename) {
    const r = await http.get(url, { params: params || {}, responseType: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([r.data]));
    a.download = filename || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const MENU_ICONS = { dashboard: '🏠', farmers: '👨‍🌾', categories: '🌾', origins: '📍',
    supplies: '📦', intentions: '🛒', orders: '🧾', inventory: '🏬',
    announcements: '📣', analysis: '📊', users: '👥', settings: '⚙️',
    oplogs: '📋', profile: '👤' };

  const LAYOUT_TPL = `
  <div class="layout" v-if="user">
    <aside class="sidebar">
      <div class="brand">
        <div class="logo">🌾</div>
        <h1>乡村特色农产品<br>产销信息管理系统</h1>
        <p>AGRI PRODUCT MS</p>
      </div>
      <el-menu :default-active="route" @select="go">
        <el-menu-item v-for="p in pages" :key="p.path" :index="p.path">
          {{ MENU_ICONS[p.icon] || '📄' }}　{{ p.title }}
        </el-menu-item>
      </el-menu>
    </aside>
    <div class="main-area">
      <header class="topbar">
        <span class="crumb">{{ current ? current.title : '' }}</span>
        <div class="spacer"></div>
        <span class="today">📅 {{ today }}</span>
        <span class="ai-badge" @click="aiOpen = true">🤖 AI 助手</span>
        <el-dropdown @command="onCmd">
          <span style="cursor:pointer">👤 {{ user.realName || user.username }}（{{ roleName }}）</span>
          <template #dropdown><el-dropdown-menu>
            <el-dropdown-item command="profile">个人中心</el-dropdown-item>
            <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
          </el-dropdown-menu></template>
        </el-dropdown>
      </header>
      <main class="content">
        <component :is="current.component" v-if="current" :key="route"/>
      </main>
    </div>
    <ai-panel v-model="aiOpen" :user="user"></ai-panel>
  </div>`;

  const Layout = {
    template: LAYOUT_TPL,
    data() { return { user: null, pages: [], route: '', aiOpen: false, MENU_ICONS, today: '' }; },
    computed: {
      current() { return this.pages.find(p => p.path === this.route) || null; },
      roleName() { return ({ admin: '管理员', farmer: '农户', buyer: '采购商' })[this.user.role] || this.user.role; }
    },
    async created() {
      const d = new Date();
      this.today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0') + ' 周' + '日一二三四五六'[d.getDay()];
      const me = await get('/api/me');
      if (!ok(me)) { location.href = '/login'; return; }
      window.CURRENT_USER = me.data;
      this.user = me.data;
      this.pages = PAGES.filter(p => !p.roles || p.roles.includes(this.user.role));
      this.syncRoute();
      window.addEventListener('hashchange', () => this.syncRoute());
      // 个人中心保存资料后同步顶栏显示
      window.addEventListener('user-updated', async () => {
        const m = await get('/api/me');
        if (ok(m)) this.user = m.data;
      });
    },
    methods: {
      syncRoute() {
        const h = (location.hash || '#/dashboard').replace('#/', '');
        this.route = this.pages.some(p => p.path === h) ? h : (this.pages[0] && this.pages[0].path) || '';
      },
      go(path) { location.hash = '#/' + path; },
      async onCmd(cmd) {
        if (cmd === 'logout') { await post('/api/logout'); location.href = '/login'; }
        else if (cmd === 'profile') { location.hash = '#/profile'; }
      }
    }
  };

  function boot() {
    const app = Vue.createApp(Layout);
    app.use(ElementPlus, { locale: ElementPlusLocaleZhCn });
    for (const [name, comp] of Object.entries(ElementPlusIconsVue)) {
      app.component(name, comp);
    }
    app.component('ai-panel', window.AiPanel);
    app.config.globalProperties.$http = http;
    app.mount('#app');
  }

  return { boot, get, post, ok, fmtMoney, download };
})();
