/* 工作台（角色差异化数据看板：管理员全局经营 / 农户我的货源 / 采购商我的采购） */
(function () {
  const TPL = `
  <div class="page-anim">
    <div class="stat-grid">
      <div class="stat-card" v-for="s in cards" :key="s.lbl">
        <div class="ico" :style="{ background: s.color }">{{ s.ico }}</div>
        <div>
          <div class="val">{{ s.val }}</div>
          <div class="lbl">{{ s.lbl }}</div>
          <div v-if="s.sub" class="sub" :class="{ up: s.up === true, down: s.up === false }">{{ s.sub }}</div>
        </div>
      </div>
    </div>
    <div class="chart-grid" v-if="role === 'admin'">
      <div class="panel">
        <div class="chart-title">近 6 个月订单趋势</div>
        <div id="chTrend" class="chart-box"></div>
      </div>
      <div class="panel">
        <div class="chart-title">在售货源品类分布（数量）</div>
        <div id="chCat" class="chart-box"></div>
      </div>
      <div class="panel">
        <div class="chart-title">库存状态</div>
        <div id="chStock" class="chart-box"></div>
      </div>
      <div class="panel">
        <div class="chart-title">采购意向状态</div>
        <div id="chIntent" class="chart-box"></div>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px">
      <div class="panel" v-if="role === 'admin'">
        <div class="section-title">⚠️ 库存预警（低于阈值）</div>
        <el-table :data="lowStock" size="small" stripe>
          <el-table-column prop="productName" label="产品"/>
          <el-table-column prop="warehouse" label="仓库"/>
          <el-table-column label="库存">
            <template #default="{row}">
              <span class="txt-low">{{ row.currentQty }} {{ row.unit }}</span>
              <span style="color:#999"> / 预警 {{ row.warnQty }}</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div class="panel" v-else>
        <div class="section-title">🧭 快捷入口</div>
        <div class="quick-grid">
          <div class="quick-item" v-for="q in quicks" :key="q.label" @click="go(q.path)">
            <span class="qi">{{ q.ico }}</span><b>{{ q.label }}</b><i>{{ q.desc }}</i>
          </div>
        </div>
      </div>
      <div class="panel">
        <div class="section-title">📣 最新助农公告 <el-link type="primary" :underline="false" style="font-size:12px;font-weight:400" @click="goAnns">全部 ›</el-link></div>
        <div v-for="a in anns" :key="a.id" class="ann-row" @click="openAnn(a)">
          <el-tag v-if="a.isPinned" type="danger" size="small" style="margin-right:6px">置顶</el-tag>
          <el-tag size="small" style="margin-right:6px" :type="aTypeColor(a.aType)">{{ a.aType }}</el-tag>
          <span class="ann-title">{{ a.title }}</span>
          <span class="ann-date">{{ a.createdAt.slice(0,10) }}</span>
        </div>
      </div>
    </div>
    <el-dialog v-model="annDlg" :title="annRow ? annRow.title : ''" width="640px">
      <template v-if="annRow">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;padding-bottom:10px;border-bottom:1px dashed #e4eee6">
          <el-tag :type="aTypeColor(annRow.aType)" size="small">{{ annRow.aType }}</el-tag>
          <el-tag v-if="annRow.isPinned" type="danger" size="small">置顶</el-tag>
          <span style="color:#98a89c;font-size:12px">发布人：{{ annRow.publisher }}　·　{{ annRow.createdAt }}</span>
        </div>
        <div style="white-space:pre-wrap;line-height:2;font-size:13.5px">{{ annRow.content }}</div>
      </template>
      <template #footer>
        <el-button @click="annDlg = false">关 闭</el-button>
      </template>
    </el-dialog>
  </div>`;
  const COLORS = ['#3f9d63', '#57b6e8', '#f0a04b', '#9a7de2', '#e8727c', '#67c68d', '#d9b23f'];
  PAGES.push({
    path: 'dashboard', title: '工作台', icon: 'dashboard',
    component: {
      template: TPL,
      data() {
        return { role: (window.CURRENT_USER || {}).role || 'admin',
          cards: [], lowStock: [], anns: [], annRow: null, annDlg: false,
          quicks: [], _charts: [], _resize: null };
      },
      async created() {
        if (this.role === 'farmer') {
          this.quicks = [
            { ico: '📦', label: '登记新货源', desc: '上架农产品，平台审核后开卖', path: 'supplies' },
            { ico: '🧾', label: '我的订单', desc: '跟踪货源成交与发货', path: 'orders' },
            { ico: '📣', label: '助农公告', desc: '补贴政策与市场行情', path: 'announcements' },
            { ico: '👤', label: '个人中心', desc: '维护账号与联系资料', path: 'profile' }];
        } else if (this.role === 'buyer') {
          this.quicks = [
            { ico: '🛒', label: '发布求购', desc: '登记采购需求，等待对接', path: 'intentions' },
            { ico: '🧾', label: '我的订单', desc: '查看成交与发货进度', path: 'orders' },
            { ico: '📣', label: '助农公告', desc: '政策扶持与行情动态', path: 'announcements' },
            { ico: '👤', label: '个人中心', desc: '维护账号与联系资料', path: 'profile' }];
        }
        const [ov, low, ann] = await Promise.all([
          App.get('/api/stats/overview'),
          this.role === 'admin' ? App.get('/api/stats/low-stock') : Promise.resolve(null),
          App.get('/api/announcements', { size: 5 })]);
        if (App.ok(ov)) {
          const d = ov.data;
          if (this.role === 'farmer') {
            this.cards = [
              { lbl: '我的货源', val: d.supplyCount + ' 条', ico: '📦', color: '#3f9d63',
                sub: '待审核 ' + d.supplyPending + ' 条' },
              { lbl: '在售中', val: d.supplyOnSale + ' 条', ico: '✅', color: '#57b6e8' },
              { lbl: '关联订单', val: d.orderCount + ' 笔', ico: '🧾', color: '#9a7de2' },
              { lbl: '累计成交', val: App.fmtMoney(d.orderAmount), ico: '💰', color: '#e8727c' },
              { lbl: '求购行情', val: d.intentionOpen + ' 条', ico: '🛒', color: '#f0a04b' }];
          } else if (this.role === 'buyer') {
            this.cards = [
              { lbl: '我的求购', val: d.intentionCount + ' 条', ico: '🛒', color: '#f0a04b',
                sub: '求购中 ' + d.intentionOpen + ' 条' },
              { lbl: '在售货源', val: d.supplyOnSale + ' 条', ico: '📦', color: '#57b6e8' },
              { lbl: '我的订单', val: d.orderCount + ' 笔', ico: '🧾', color: '#9a7de2' },
              { lbl: '累计采购', val: App.fmtMoney(d.orderAmount), ico: '💰', color: '#e8727c' }];
          } else {
            const momTxt = (d.monthChange === null || d.monthChange === undefined)
              ? '本月成交 ¥' + Number(d.monthAmount || 0).toLocaleString('zh-CN')
              : '环比 ' + (d.monthChange >= 0 ? '↑ +' : '↓ ') + d.monthChange + '%';
            this.cards = [
              { lbl: '在册农户', val: d.farmerCount + ' 户', ico: '👨‍🌾', color: '#3f9d63' },
              { lbl: '在售货源', val: d.supplyOnSale + ' 条', ico: '📦', color: '#57b6e8',
                sub: '待审核 ' + d.supplyPending + ' 条' },
              { lbl: '求购中意向', val: d.intentionOpen + ' 条', ico: '🛒', color: '#f0a04b' },
              { lbl: '有效订单', val: d.orderCount + ' 笔', ico: '🧾', color: '#9a7de2' },
              { lbl: '成交总额', val: App.fmtMoney(d.orderAmount), ico: '💰', color: '#e8727c',
                sub: momTxt, up: d.monthChange === null || d.monthChange === undefined ? null : d.monthChange >= 0 },
              { lbl: '库存预警', val: d.lowStockCount + ' 项', ico: '⚠️', color: '#d8453f' }];
          }
        }
        this.lowStock = App.ok(low) ? low.data : [];
        this.anns = App.ok(ann) ? ann.data.list : [];
        if (this.role === 'admin') Vue.nextTick(() => this.renderCharts());
      },
      beforeUnmount() {
        if (this._resize) window.removeEventListener('resize', this._resize);
        this._charts.forEach(c => c.dispose());
      },
      methods: {
        openAnn(a) { this.annRow = a; this.annDlg = true; },
        go(path) { location.hash = '#/' + path; },
        goAnns() { location.hash = '#/announcements'; },
        aTypeColor(t) { return ({ '政策扶持': 'success', '补贴信息': 'warning', '活动通知': 'primary', '行情动态': 'danger' })[t] || 'info'; },
        mk(id) {
          const c = echarts.init(document.getElementById(id));
          this._charts.push(c);
          if (!this._resize) {
            this._resize = () => this._charts.forEach(x => x.resize());
            window.addEventListener('resize', this._resize);
          }
          return c;
        },
        async renderCharts() {
          const r = await App.get('/api/stats/charts');
          if (!App.ok(r)) return;
          const d = r.data;
          this.mk('chTrend').setOption({
            tooltip: { trigger: 'axis' }, legend: { data: ['成交金额', '订单数'] },
            grid: { left: 60, right: 50, top: 40, bottom: 30 },
            xAxis: { type: 'category', data: d.orderTrend.months },
            yAxis: [{ type: 'value', name: '金额(元)' }, { type: 'value', name: '笔' }],
            series: [{ name: '成交金额', type: 'bar', data: d.orderTrend.amounts, itemStyle: { color: '#3f9d63', borderRadius: [4, 4, 0, 0] } },
                     { name: '订单数', type: 'line', yAxisIndex: 1, data: d.orderTrend.counts, smooth: true, itemStyle: { color: '#f0a04b' } }] });
          this.mk('chCat').setOption({
            tooltip: { trigger: 'item' }, color: COLORS,
            series: [{ type: 'pie', radius: ['38%', '66%'], center: ['50%', '52%'],
              label: { formatter: '{b}: {c}' }, data: d.categoryDist.length ? d.categoryDist : [{ name: '暂无数据', value: 0 }] }] });
          this.mk('chStock').setOption({
            tooltip: {}, xAxis: { type: 'category', data: ['库存充足', '低于预警'] },
            yAxis: { type: 'value' }, grid: { left: 50, right: 30, top: 30, bottom: 30 },
            series: [{ type: 'bar', barWidth: 60, data: [
              { value: d.stockStatus.normal, itemStyle: { color: '#3f9d63', borderRadius: [4, 4, 0, 0] } },
              { value: d.stockStatus.low, itemStyle: { color: '#d8453f', borderRadius: [4, 4, 0, 0] } }] }] });
          const ist = d.intentionStatus;
          this.mk('chIntent').setOption({
            tooltip: { trigger: 'item' }, color: ['#f0a04b', '#3f9d63', '#b3bfb6'],
            series: [{ type: 'pie', radius: '60%', center: ['50%', '52%'],
              data: Object.keys(ist).map(k => ({ name: k, value: ist[k] })) }] });
        }
      }
    }
  });
})();
