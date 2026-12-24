/* 通用 CRUD 页面工厂（所有列表页共用） */
window.CRUD_TPL = `
<div class="page-anim">
  <div class="panel">
    <div class="toolbar">
      <el-input v-model="kw" :placeholder="cfg.searchPh || '输入关键词，回车查询'" clearable style="width:230px" @keyup.enter="load(1)" @clear="load(1)"/>
      <el-button type="primary" plain @click="load(1)">查询</el-button>
      <el-select v-for="f in (cfg.filters || [])" :key="f.key" v-model="fq[f.key]" :placeholder="f.ph || '全部'" clearable style="width:130px" @change="load(1)">
        <el-option v-for="o in f.options" :key="o.value" :label="o.label" :value="o.value"/>
      </el-select>
      <el-button v-for="(t, i) in (cfg.topActions || [])" :key="'t' + i" :type="t.type || 'primary'" plain @click="runTop(t)">{{ t.label }}</el-button>
      <div class="grow"></div>
      <el-button v-if="cfg.exportName && isAdmin" @click="doExport">⬇ 导出</el-button>
      <el-button v-if="canWrite" type="primary" @click="openEdit()">＋ 新增{{ cfg.title }}</el-button>
    </div>
    <el-table :data="rows" v-loading="loading" stripe>
      <el-table-column v-for="c in cfg.columns" :key="c.prop" :prop="c.prop" :label="c.label" :width="c.width" :min-width="c.minW" show-overflow-tooltip>
        <template #default="{ row }">
          <el-tag v-if="c.tag && row[c.prop]" :type="tagType(row[c.prop])" size="small">{{ row[c.prop] }}</el-tag>
          <el-link v-else-if="c.link" type="primary" :underline="false" style="font-weight:500" @click="rowClick(row)">{{ row[c.prop] }}</el-link>
          <span v-else-if="c.fmt" :class="c.cls ? c.cls(row) : ''">{{ c.fmt(row) }}</span>
          <span v-else>{{ row[c.prop] === null || row[c.prop] === undefined ? '' : row[c.prop] }}</span>
        </template>
      </el-table-column>
      <el-table-column v-if="opVisible" label="操作" :width="cfg.opWidth || 150" fixed="right">
        <template #default="{ row }">
          <el-button v-for="(a, i) in (cfg.rowActions || [])" :key="i" v-show="showAction(a, row)"
            link :type="a.type || 'primary'" @click="runAction(a, row)">{{ typeof a.label === 'function' ? a.label(row) : a.label }}</el-button>
          <el-button v-if="canWrite" link type="primary" @click="openEdit(row)">编辑</el-button>
          <el-popconfirm v-if="canWrite && !cfg.noDelete" title="确定删除这条记录吗？" @confirm="del(row)">
            <template #reference><el-button link type="danger">删除</el-button></template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>
    <div class="pager">
      <el-pagination background layout="total, prev, pager, next, sizes" :total="total"
        v-model:current-page="page" v-model:page-size="size" @current-change="load()" @size-change="load(1)"/>
    </div>
  </div>
  <el-dialog v-model="dlg" :title="(form.id ? '编辑' : '新增') + cfg.title" width="620px" destroy-on-close>
    <el-form label-width="105px">
      <el-form-item v-for="f in visibleFields" :key="f.key" :label="f.label" :required="f.required">
        <el-select v-if="f.type === 'select'" v-model="form[f.key]" style="width:100%" :clearable="!f.required">
          <el-option v-for="o in (f.options || opts[f.key] || [])" :key="o.value" :label="o.labelFn ? o.labelFn(o.raw) : o.label" :value="o.value"/>
        </el-select>
        <el-input-number v-else-if="f.type === 'number'" v-model="form[f.key]" :min="0" :precision="f.precision || 0" controls-position="right" style="width:100%"/>
        <el-date-picker v-else-if="f.type === 'date'" v-model="form[f.key]" type="date" value-format="YYYY-MM-DD" style="width:100%"/>
        <el-input v-else-if="f.type === 'textarea'" v-model="form[f.key]" type="textarea" :rows="3" :placeholder="f.ph"/>
        <el-input v-else-if="f.type === 'password'" v-model="form[f.key]" type="password" :placeholder="f.ph" show-password/>
        <el-input v-else v-model="form[f.key]" :placeholder="f.ph"/>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="dlg = false">取 消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保 存</el-button>
    </template>
  </el-dialog>
  <el-dialog v-model="aiDlg" :title="aiTitle" width="560px">
    <div style="white-space:pre-wrap;line-height:1.9;font-size:13.5px;max-height:55vh;overflow:auto">{{ aiContent }}</div>
    <template #footer>
      <el-button v-for="(a, i) in aiActions" :key="'a' + i" type="success" plain @click="runAiAction(a)">{{ a.label }}</el-button>
      <el-button @click="copyAi">复制内容</el-button>
      <el-button type="primary" @click="aiDlg = false">知道了</el-button>
    </template>
  </el-dialog>
  <el-dialog v-model="viewDlg" :title="(viewRow && (viewRow.title || viewRow.productName || viewRow.orderNo)) || '详情'" width="640px">
    <template v-if="viewRow">
      <div style="white-space:pre-wrap;line-height:2;font-size:13.5px">{{ viewRow.content || viewRow.description || viewRow.remark || '（无更多内容）' }}</div>
      <div style="margin-top:12px;padding-top:10px;border-top:1px dashed #e4eee6;color:#98a89c;font-size:12px" v-if="viewRow.createdAt">发布时间：{{ viewRow.createdAt }}</div>
    </template>
  </el-dialog>
</div>`;

window.crudPage = function (cfg) {
  return { path: cfg.path, title: cfg.title, icon: cfg.icon, roles: cfg.roles,
    component: {
      data() { return { cfg, rows: [], total: 0, page: 1, size: 10, kw: '', fq: {},
        loading: false, dlg: false, saving: false, form: {}, opts: {},
        aiDlg: false, aiTitle: '', aiContent: '', aiActions: [],
        viewRow: null, viewDlg: false }; },
      computed: {
        myRole() { return (window.CURRENT_USER || {}).role || ''; },
        isAdmin() { return this.myRole === 'admin'; },
        canWrite() { return !cfg.readOnly && (!cfg.writeRoles || cfg.writeRoles.indexOf(this.myRole) >= 0); },
        visibleFields() { return (cfg.fields || []).filter(f => !f.roles || f.roles.indexOf(this.myRole) >= 0); },
        opVisible() {
          if (cfg.readOnly) return false;
          if (this.canWrite) return true;
          return (cfg.rowActions || []).some(a => !a.roles || a.roles.indexOf(this.myRole) >= 0);
        }
      },
      created() { this.load(1); this.loadOpts(); },
      methods: Object.assign({
        async load(p) { if (p) this.page = p; this.loading = true;
          const r = await App.get(cfg.api, Object.assign({ page: this.page, size: this.size, keyword: this.kw }, this.fq));
          this.loading = false;
          if (App.ok(r)) { this.rows = r.data.list; this.total = r.data.total; } },
        async loadOpts() {
          for (const o of (cfg.opts || [])) {
            const r = await App.get(o.url, o.params || { size: 999 });
            const list = Array.isArray(r.data) ? r.data : ((r.data && r.data.list) || []);
            this.opts[o.key] = list.map(x => ({ label: x[o.label], value: x[o.value],
              labelFn: o.labelFn, raw: x }));
          } },
        openEdit(row) { this.form = row ? (cfg.toForm ? cfg.toForm(row) : Object.assign({}, row)) : {}; this.dlg = true; },
        async save() {
          this.saving = true;
          const r = await App.post(cfg.api + '/' + (this.form.id || 0), this.form);
          this.saving = false;
          if (App.ok(r)) { ElementPlus.ElMessage.success(r.msg || '保存成功'); this.dlg = false; this.load(); }
          else ElementPlus.ElMessage.error(r.msg || '保存失败'); },
        async del(row) {
          const r = await App.post(cfg.api + '/' + row.id + '/delete');
          if (App.ok(r)) { ElementPlus.ElMessage.success(r.msg || '删除成功'); this.load(); }
          else ElementPlus.ElMessage.error(r.msg || '删除失败'); },
        doExport() {
          const name = cfg.exportName + '_' + new Date().toISOString().slice(0, 10) + '.csv';
          App.download(cfg.api + '/export', Object.assign({ keyword: this.kw }, this.fq), name)
            .then(() => ElementPlus.ElMessage.success('已导出：' + name))
            .catch(() => ElementPlus.ElMessage.error('导出失败，请重试')); },
        doAi(url, payload, title, actions) {
          this.aiTitle = title; this.aiActions = actions || [];
          this.aiContent = '🤖 AI 正在分析中，请稍候…'; this.aiDlg = true;
          App.post(url, payload).then(r => {
            if (!App.ok(r)) { this.aiContent = r.msg || 'AI 调用失败'; return; }
            if (r.data.reply) this.aiContent = r.data.reply;
            else if (r.data.matches && r.data.matches.length) {
              const ms = r.data.matches;
              if (ms[0].productName !== undefined) {
                this.aiContent = '为您匹配到 ' + ms.length + ' 个合适货源：\n\n' +
                  ms.map((m, i) => (i + 1) + '. 【' + m.productName + '】' + (m.farmerName || '') +
                    '　报价 ' + m.price + ' 元/' + m.unit + '　库存 ' + m.quantity +
                    '\n   匹配度 ' + m.score + ' 分\n   推荐理由：' + m.reason).join('\n\n') +
                  '\n\n💡 可在「订单记录」中新建订单完成交易。';
              } else {
                this.aiContent = '为您匹配到 ' + ms.length + ' 个意向采购方：\n\n' +
                  ms.map((m, i) => (i + 1) + '. 【' + (m.company || m.buyerName) + '】采购 ' + m.categoryName +
                    '　需求量 ' + m.quantity + (m.expectedPrice ? '　期望价 ¥' + m.expectedPrice : '　价格面议') +
                    '\n   匹配度 ' + m.score + ' 分　联系方式：' + (m.contact || '见采购意向') +
                    '\n   推荐理由：' + m.reason).join('\n\n') +
                  '\n\n💡 可直接联系采购方，或在「订单记录」中登记成交。';
              }
            } else this.aiContent = '未找到匹配的结果，可稍后重试或调整条件。';
          }).catch(() => { this.aiContent = '网络异常，请稍后重试'; }); },
        runAction(a, row) { a.fn(row, this); },
        showAction(a, row) {
          if (a.roles && a.roles.indexOf(this.myRole) < 0) return false;
          return typeof a.label === 'function' ? !!a.label(row) : true;
        },
        runTop(t) { t.fn(this); },
        runAiAction(a) { a.fn(this.aiContent, this); },
        copyAi() {
          navigator.clipboard.writeText(this.aiContent).then(
            () => ElementPlus.ElMessage.success('已复制到剪贴板'),
            () => ElementPlus.ElMessage.error('复制失败')); },
        rowClick(row) { this.viewRow = row; this.viewDlg = true; },
        tagType(v) { return ({ '正常': 'success', '停用': 'info', '在售': 'success', '待审核': 'warning',
          '已下架': 'info', '求购中': 'warning', '已成交': 'success', '已关闭': 'info',
          '待确认': 'warning', '已发货': 'primary', '已完成': 'success', '已取消': 'danger',
          '新增': 'success', '修改': 'primary', '删除': 'danger', '审核': 'warning',
          '状态': 'primary', '调整': 'warning', '导出': 'info', 'AI': 'success', '登录': 'info' })[v] || 'info'; }
      }, cfg.methods || {}),
      template: CRUD_TPL + (cfg.extraTpl || '') } };
};
