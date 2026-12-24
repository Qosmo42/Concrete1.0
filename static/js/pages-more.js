/* 助农公告 + 系统用户 + 操作日志 + 个人中心 */
PAGES.push(crudPage({
  path: 'announcements', title: '助农公告', icon: 'announcements', api: '/api/announcements',
  writeRoles: ['admin'],  // 公告发布仅管理员，全员可读
  searchPh: '公告标题',
  exportName: '助农公告',
  filters: [{ key: 'aType', ph: '全部类型',
    options: ['政策扶持', '补贴信息', '活动通知', '行情动态'].map(v => ({ label: v, value: v })) }],
  columns: [
    { prop: 'title', label: '公告标题', minW: 240, link: true },
    { prop: 'aType', label: '类型', width: 100, tag: true },
    { prop: 'publisher', label: '发布人', width: 110 },
    { prop: 'isPinned', label: '置顶', width: 80, fmt: r => r.isPinned ? '📌 置顶' : '' },
    { prop: 'createdAt', label: '发布时间', width: 150 }],
  fields: [
    { key: 'title', label: '公告标题', required: true },
    { key: 'a_type', label: '公告类型', type: 'select', options: ['政策扶持', '补贴信息', '活动通知', '行情动态'].map(v => ({ label: v, value: v })) },
    { key: 'publisher', label: '发布人' },
    { key: 'is_pinned', label: '是否置顶', type: 'select', options: [{ label: '📌 置顶', value: true }, { label: '常规', value: false }] },
    { key: 'content', label: '公告正文', type: 'textarea', required: true }],
  toForm: r => ({ id: r.id, title: r.title, content: r.content, a_type: r.aType,
    publisher: r.publisher, is_pinned: r.isPinned })
}));

PAGES.push(crudPage({
  path: 'users', title: '系统用户', icon: 'users', api: '/api/users', roles: ['admin'],
  searchPh: '登录名 / 姓名',
  exportName: '系统用户',
  columns: [
    { prop: 'username', label: '登录名', width: 130 },
    { prop: 'realName', label: '姓名', width: 110 },
    { prop: 'role', label: '角色', width: 100, tag: true, fmt: r => ({ admin: '管理员', farmer: '农户', buyer: '采购商' })[r.role] || r.role },
    { prop: 'phone', label: '联系电话', width: 130 },
    { prop: 'createdAt', label: '创建时间', minW: 150 }],
  fields: [
    { key: 'username', label: '登录名', required: true },
    { key: 'password', label: '登录密码', type: 'password', ph: '新增必填；编辑时留空表示不修改' },
    { key: 'role', label: '角色', type: 'select', options: [{ label: '管理员', value: 'admin' }, { label: '农户', value: 'farmer' }, { label: '采购商', value: 'buyer' }] },
    { key: 'real_name', label: '姓名' },
    { key: 'phone', label: '联系电话' }],
  toForm: r => ({ id: r.id, username: r.username, role: r.role, real_name: r.realName, phone: r.phone })
}));

PAGES.push(crudPage({
  path: 'oplogs', title: '操作日志', icon: 'oplogs', api: '/api/oplogs', roles: ['admin'],
  searchPh: '操作人 / 模块 / 动作 / 详情',
  readOnly: true,
  opWidth: 0,
  topActions: [{ label: '🧹 清空日志', type: 'danger', fn: ctx => {
    ElementPlus.ElMessageBox.confirm('确定清空全部操作日志吗？此操作不可恢复。', '清空日志',
      { type: 'warning', confirmButtonText: '清空', cancelButtonText: '取消' }).then(async () => {
      const r = await App.post('/api/oplogs/clear');
      if (App.ok(r)) { ElementPlus.ElMessage.success(r.msg); ctx.load(); }
      else ElementPlus.ElMessage.error(r.msg);
    }).catch(() => {}); } }],
  columns: [
    { prop: 'createdAt', label: '操作时间', width: 150 },
    { prop: 'username', label: '操作人', width: 100 },
    { prop: 'role', label: '角色', width: 85, fmt: r => ({ admin: '管理员', farmer: '农户', buyer: '采购商' })[r.role] || r.role },
    { prop: 'module', label: '功能模块', width: 105 },
    { prop: 'action', label: '动作', width: 80, tag: true },
    { prop: 'detail', label: '操作详情', minW: 280 },
    { prop: 'ip', label: '来源 IP', width: 115 }]
}));

PAGES.push({
  path: 'profile', title: '个人中心', icon: 'profile',
  component: {
    template: `
    <div class="page-anim profile-page">
      <el-skeleton v-if="!user" :rows="6" animated class="panel"/>
      <template v-else>
        <div class="panel profile-head">
          <div class="avatar-circle" aria-hidden="true">{{ avatarChar }}</div>
          <div class="profile-meta">
            <div class="profile-name">{{ user.realName || user.username }}
              <el-tag size="small" effect="light">{{ roleName }}</el-tag>
              <el-tag v-if="infoDirty" type="warning" effect="plain" size="small">资料有未保存修改</el-tag>
            </div>
            <div class="profile-sub">账号 {{ user.username }} · 注册于 {{ user.createdAt }} · 手机 {{ maskedPhone || '未绑定' }}</div>
          </div>
        </div>
        <div class="profile-grid">
          <div class="panel">
            <div class="section-title">👤 基本资料</div>
            <el-form ref="infoForm" :model="info" :rules="infoRules" :label-position="isMobile ? 'top' : 'right'" label-width="90px" style="margin-top:10px">
              <el-form-item label="登录名"><el-input :model-value="user.username" disabled/></el-form-item>
              <el-form-item label="角色"><el-input :model-value="roleName" disabled/></el-form-item>
              <el-form-item label="姓名" prop="real_name"><el-input v-model="info.real_name" placeholder="真实姓名" maxlength="50"/></el-form-item>
              <el-form-item label="联系电话" prop="phone"><el-input v-model="info.phone" placeholder="11 位手机号，选填" maxlength="11" clearable/></el-form-item>
              <el-form-item label="注册时间"><el-input :model-value="user.createdAt" disabled/></el-form-item>
              <el-form-item>
                <el-button type="primary" :loading="saving" @click="saveInfo">保存资料</el-button>
                <el-button v-if="infoDirty" :disabled="saving" @click="resetInfo">放弃修改</el-button>
              </el-form-item>
            </el-form>
          </div>
          <div class="panel">
            <div class="section-title">🔒 修改密码</div>
            <el-form ref="pwForm" :model="pw" :rules="pwRules" :label-position="isMobile ? 'top' : 'right'" label-width="90px" style="margin-top:10px">
              <el-form-item label="原密码" prop="old">
                <el-input v-model="pw.old" type="password" show-password autocomplete="current-password" placeholder="请输入当前密码"/>
              </el-form-item>
              <el-form-item label="新密码" prop="new1">
                <el-input v-model="pw.new1" type="password" show-password autocomplete="new-password" placeholder="至少 6 位，建议字母+数字组合"/>
                <div v-if="pw.new1" class="pw-strength" aria-hidden="true"><span class="bar" :class="pwStrength.cls" :style="{width: pwStrength.pct}"></span></div>
                <div v-if="pw.new1" class="pw-strength-label" :style="{color: pwStrength.color}">密码强度：{{ pwStrength.text }}</div>
              </el-form-item>
              <el-form-item label="确认新密码" prop="new2">
                <el-input v-model="pw.new2" type="password" show-password autocomplete="new-password" placeholder="再次输入新密码"/>
              </el-form-item>
              <el-form-item>
                <el-button type="primary" :loading="savingPw" @click="savePw">确认修改</el-button>
                <el-button v-if="pw.old || pw.new1 || pw.new2" :disabled="savingPw" @click="$refs.pwForm.resetFields()">清空</el-button>
              </el-form-item>
            </el-form>
            <el-alert type="info" :closable="false" show-icon
              title="安全提示" description="建议定期修改密码，不要使用过于简单的密码。修改成功后下次登录请使用新密码。"/>
          </div>
        </div>
      </template>
    </div>`,
    data() {
      return {
        user: null, info: { real_name: '', phone: '' }, infoBase: '',
        pw: { old: '', new1: '', new2: '' }, saving: false, savingPw: false,
        isMobile: window.innerWidth < 760,
        infoRules: {
          real_name: [{ max: 50, message: '姓名不能超过 50 字', trigger: 'blur' }],
          phone: [{ pattern: /^1[3-9]\d{9}$/, message: '请输入正确的 11 位手机号', trigger: 'blur' }]
        },
        pwRules: {
          old: [{ required: true, message: '请输入原密码', trigger: 'blur' }],
          new1: [
            { required: true, message: '请输入新密码', trigger: 'blur' },
            { min: 6, message: '新密码至少 6 位', trigger: 'blur' }],
          new2: [
            { required: true, message: '请再次输入新密码', trigger: 'blur' },
            { validator: (rule, v, cb) => (v === this.pw.new1 ? cb() : cb(new Error('两次输入的新密码不一致'))), trigger: 'blur' }]
        }
      };
    },
    computed: {
      roleName() { return this.user ? ({ admin: '管理员', farmer: '农户', buyer: '采购商' })[this.user.role] || this.user.role : ''; },
      avatarChar() { return this.user ? (this.user.realName || this.user.username || '用户').charAt(0).toUpperCase() : ''; },
      maskedPhone() {
        const p = (this.user && this.user.phone) || '';
        return p.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
      },
      infoDirty() { return this.infoBase !== '' && JSON.stringify(this.info) !== this.infoBase; },
      pwStrength() {
        const v = this.pw.new1 || '';
        if (!v) return { pct: '0', text: '', cls: '', color: '' };
        let score = 0;
        if (v.length >= 6) score++;
        if (v.length >= 10) score++;
        if (/[A-Za-z]/.test(v) && /\d/.test(v)) score++;
        if (/[^A-Za-z0-9]/.test(v)) score++;
        if (score <= 1) return { pct: '33%', text: '弱', cls: 'low', color: '#d8453f' };
        if (score <= 2) return { pct: '66%', text: '中', cls: 'mid', color: '#e6a23c' };
        return { pct: '100%', text: '强', cls: 'high', color: '#3f9d63' };
      }
    },
    async created() {
      const r = await App.get('/api/me');
      if (App.ok(r) && r.data) {
        this.user = r.data;
        this.info.real_name = r.data.realName || '';
        this.info.phone = r.data.phone || '';
        this.infoBase = JSON.stringify(this.info);
      } else ElementPlus.ElMessage.error(r.msg || '用户信息加载失败');
      this._onResize = () => { this.isMobile = window.innerWidth < 760; };
      window.addEventListener('resize', this._onResize);
      this._beforeUnload = e => {
        if (this.infoDirty) { e.preventDefault(); e.returnValue = ''; }
      };
      window.addEventListener('beforeunload', this._beforeUnload);
    },
    beforeUnmount() {
      window.removeEventListener('resize', this._onResize);
      window.removeEventListener('beforeunload', this._beforeUnload);
    },
    methods: {
      async saveInfo() {
        try { await this.$refs.infoForm.validate(); } catch (e) { return; }
        this.saving = true;
        const r = await App.post('/api/profile', this.info);
        this.saving = false;
        if (App.ok(r)) {
          ElementPlus.ElMessage.success(r.msg || '资料已更新');
          if (r.data) {
            this.user = Object.assign({}, this.user, { realName: r.data.realName, phone: r.data.phone });
            this.infoBase = JSON.stringify(this.info);
            window.dispatchEvent(new CustomEvent('user-updated'));  // 同步顶栏显示
          }
        } else ElementPlus.ElMessage.error(r.msg || '保存失败');
      },
      resetInfo() {
        this.info = JSON.parse(this.infoBase);
        this.$refs.infoForm.clearValidate();
      },
      async savePw() {
        try { await this.$refs.pwForm.validate(); } catch (e) { return; }
        this.savingPw = true;
        const r = await App.post('/api/profile/password', { old: this.pw.old, new: this.pw.new1 });
        this.savingPw = false;
        if (App.ok(r)) {
          ElementPlus.ElMessage.success(r.msg || '密码修改成功，下次登录请使用新密码');
          this.$refs.pwForm.resetFields();
        } else ElementPlus.ElMessage.error(r.msg || '修改失败');
      }
    }
  }
});
