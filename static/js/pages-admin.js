/* 数据分析 + AI 设置 */
PAGES.push({
  path: 'analysis', title: '数据分析', icon: 'analysis', roles: ['admin'],
  component: {
    template: `
    <div class="page-anim">
      <div class="chart-grid">
        <div class="panel"><div class="chart-title">近 6 个月成交金额（元）</div><div id="anTrend" class="chart-box"></div></div>
        <div class="panel"><div class="chart-title">在售货源品类分布</div><div id="anCat" class="chart-box"></div></div>
      </div>
      <div class="chart-grid" style="margin-top:14px">
        <div class="panel"><div class="chart-title">各品类成交金额（订单口径）</div><div id="anOrd" class="chart-box"></div></div>
        <div class="panel">
          <div class="toolbar" style="margin-bottom:0">
            <div class="section-title" style="margin:0">🤖 AI 经营分析报告</div>
            <div class="grow"></div>
            <el-button type="primary" :loading="loading" @click="genReport">{{ report ? '重新生成' : '一键生成报告' }}</el-button>
            <el-button v-if="report" @click="exportReport">⬇ 导出报告</el-button>
          </div>
          <div v-if="report" style="white-space:pre-wrap;line-height:2;font-size:13.5px;margin-top:14px;padding:16px;background:#f6faf6;border-radius:8px;max-height:320px;overflow:auto">{{ report }}</div>
          <el-empty v-else description="点击右上角按钮，AI 将基于系统当前数据自动生成产销经营分析报告" :image-size="90"/>
        </div>
      </div>
    </div>`,
    data() { return { loading: false, report: '', _charts: [], _resize: null }; },
    async created() { Vue.nextTick(() => this.render()); },
    beforeUnmount() {
      if (this._resize) window.removeEventListener('resize', this._resize);
      this._charts.forEach(c => c.dispose());
    },
    methods: {
      mk(id) {
        const c = echarts.init(document.getElementById(id));
        this._charts.push(c);
        if (!this._resize) {
          this._resize = () => this._charts.forEach(x => x.resize());
          window.addEventListener('resize', this._resize);
        }
        return c;
      },
      async render() {
        const r = await App.get('/api/stats/charts');
        if (!App.ok(r)) return;
        const d = r.data;
        this.mk('anTrend').setOption({
          tooltip: { trigger: 'axis' }, grid: { left: 70, right: 40, top: 30, bottom: 30 },
          xAxis: { type: 'category', data: d.orderTrend.months }, yAxis: { type: 'value' },
          series: [{ type: 'bar', data: d.orderTrend.amounts, barWidth: 36,
            itemStyle: { color: '#3f9d63', borderRadius: [5, 5, 0, 0] } }] });
        const PIE_COLORS = ['#3f9d63', '#57b6e8', '#f0a04b', '#9a7de2', '#e8727c', '#67c68d', '#d9b23f', '#8bb3d9'];
        this.mk('anCat').setOption({
          tooltip: { trigger: 'item' }, legend: { orient: 'vertical', right: 10, top: 'middle' },
          color: PIE_COLORS,
          series: [{ type: 'pie', radius: ['35%', '65%'], center: ['38%', '52%'],
            data: d.categoryDist.length ? d.categoryDist : [{ name: '暂无', value: 0 }] }] });
        this.mk('anOrd').setOption({
          tooltip: { trigger: 'item', formatter: '{b}<br/>成交额：¥{c}（{d}%）' },
          legend: { orient: 'vertical', right: 10, top: 'middle' }, color: PIE_COLORS.slice().reverse(),
          series: [{ type: 'pie', radius: ['35%', '65%'], center: ['38%', '52%'],
            data: (d.orderCatAmount && d.orderCatAmount.length) ? d.orderCatAmount : [{ name: '暂无', value: 0 }] }] });
      },
      async genReport() {
        this.loading = true;
        const r = await App.post('/api/ai/report');
        this.loading = false;
        if (App.ok(r)) this.report = r.data.reply;
        else ElementPlus.ElMessage.error(r.msg || '生成失败');
      },
      exportReport() {
        const blob = new Blob([this.report], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'AI经营分析报告_' + new Date().toISOString().slice(0, 10) + '.txt';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        ElementPlus.ElMessage.success('报告已导出');
      }
    }
  }
});

PAGES.push({
  path: 'settings', title: 'AI 设置', icon: 'settings', roles: ['admin'],
  component: {
    template: `
    <div class="page-anim ai-settings">
      <div class="panel" style="margin-bottom:14px">
        <div class="toolbar" style="margin-bottom:0">
          <div class="section-title" style="margin:0">🤖 AI 服务状态</div>
          <div class="grow"></div>
          <el-tag v-if="cfg.api_key_set" type="success" effect="light">已接入：{{ cfg.provider }} · {{ cfg.model }}</el-tag>
          <el-tag v-else type="warning" effect="light">离线演示模式</el-tag>
        </div>
        <div v-if="!cfg.api_key_set" class="ai-offline-tip">
          当前未配置 API Key，AI 功能将返回内置的模拟结果，无需外网即可完整演示。
          注册 DeepSeek 开放平台（platform.deepseek.com）创建 API Key 填入下方即可接入真实大模型；
          智谱 / 通义 / Kimi 等 OpenAI 兼容服务同样适用。
        </div>
      </div>
      <div class="panel">
        <div class="section-title">⚙️ 服务接入</div>
        <el-alert type="info" :closable="false" show-icon title="隐私说明"
          description="API Key 仅保存在服务器本地配置文件中，页面只显示末 4 位；请勿将 Key 泄露给他人或提交到代码仓库。"
          style="margin-bottom:16px"/>
        <el-form ref="form" :model="cfg" :rules="rules" :label-position="isMobile ? 'top' : 'right'" label-width="110px">
          <el-form-item label="服务商" prop="provider">
            <el-input v-model="cfg.provider" placeholder="如 DeepSeek / 智谱GLM / 通义千问" maxlength="30"/>
          </el-form-item>
          <el-form-item label="接口地址" prop="base_url">
            <el-input v-model="cfg.base_url" placeholder="https://api.deepseek.com/v1" clearable/>
          </el-form-item>
          <el-form-item label="模型名称" prop="model">
            <el-input v-model="cfg.model" placeholder="deepseek-chat" maxlength="60"/>
          </el-form-item>
          <el-form-item label="API Key" prop="api_key">
            <el-input v-model="cfg.api_key" type="password" show-password autocomplete="new-password"
              :placeholder="cfg.api_key_set ? '已保存（' + cfg.api_key + '），输入新 Key 可更换' : 'sk-...'"/>
            <div class="field-tip">留空或保持掩码不变 = 不修改已保存的 Key</div>
          </el-form-item>
        </el-form>
        <div class="section-title" style="margin-top:4px">🎛 生成参数</div>
        <el-form :label-position="isMobile ? 'top' : 'right'" label-width="110px">
          <el-form-item label="温度 temperature">
            <el-slider v-model="cfg.temperature" :min="0" :max="2" :step="0.1" show-input :show-input-controls="false" style="width:100%"/>
          </el-form-item>
          <el-form-item label="最大 Tokens">
            <el-input-number v-model="cfg.max_tokens" :min="100" :max="8192" :step="100" :precision="0"/>
            <div class="field-tip">单次回复的长度上限，越大回复越完整、耗时与费用越高</div>
          </el-form-item>
        </el-form>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <el-button type="primary" :loading="saving" @click="save">保存配置</el-button>
          <el-button :loading="testing" :disabled="saving" @click="test">测试连接</el-button>
          <el-button :disabled="saving || testing" @click="resetDefault">恢复默认参数</el-button>
          <el-tag v-if="dirty" type="warning" effect="plain" size="small">有未保存的修改</el-tag>
        </div>
        <el-alert v-if="testMsg" :type="testOk ? 'success' : 'error'" :closable="false" show-icon
          :title="testMsg" style="margin-top:14px"/>
      </div>
    </div>`,
    data() {
      return {
        cfg: { provider: '', base_url: '', model: '', api_key: '', temperature: 0.7, max_tokens: 1200, api_key_set: false },
        base: '', saving: false, testing: false, testMsg: '', testOk: false,
        isMobile: window.innerWidth < 640,
        rules: {
          provider: [{ required: true, message: '请输入服务商名称', trigger: 'blur' }],
          base_url: [
            { required: true, message: '请输入接口地址', trigger: 'blur' },
            { pattern: /^https?:\/\/\S+/i, message: '需以 http(s):// 开头', trigger: 'blur' }],
          model: [{ required: true, message: '请输入模型名称', trigger: 'blur' }]
        }
      };
    },
    computed: {
      dirty() { return this.base && JSON.stringify(this.cfg) !== this.base; }
    },
    created() {
      this.load();
      this._onResize = () => { this.isMobile = window.innerWidth < 640; };
      window.addEventListener('resize', this._onResize);
    },
    beforeUnmount() { window.removeEventListener('resize', this._onResize); },
    methods: {
      async load() {
        const r = await App.get('/api/ai/config');
        if (App.ok(r)) {
          this.cfg = Object.assign({
            provider: '', base_url: '', model: '', api_key: '',
            temperature: 0.7, max_tokens: 1200, api_key_set: false
          }, r.data);
          this.base = JSON.stringify(this.cfg);
        } else ElementPlus.ElMessage.error(r.msg || '配置加载失败');
      },
      async doSave() {
        try { await this.$refs.form.validate(); }
        catch (e) { ElementPlus.ElMessage.warning('请先完善标红的必填项'); return false; }
        this.saving = true;
        const payload = Object.assign({}, this.cfg);
        delete payload.api_key_set;
        const r = await App.post('/api/ai/config', payload);
        this.saving = false;
        if (App.ok(r)) { ElementPlus.ElMessage.success(r.msg || 'AI 配置已保存'); await this.load(); return true; }
        ElementPlus.ElMessage.error(r.msg || '保存失败');
        return false;
      },
      save() { this.doSave(); },
      async test() {
        if (this.dirty) {
          const saved = await this.doSave();  // 测试连接使用服务端已保存配置，先落盘再测
          if (!saved) return;
        }
        this.testing = true; this.testMsg = ''; this.testOk = false;
        const r = await App.post('/api/ai/test');
        this.testing = false;
        this.testOk = App.ok(r) && r.data.ok;
        this.testMsg = App.ok(r) ? r.data.msg : (r.msg || '测试失败');
      },
      resetDefault() {
        ElementPlus.ElMessageBox.confirm(
          '将把服务商、接口地址、模型与生成参数重置为 DeepSeek 默认值（已保存的 API Key 保留），确认后仍需点击「保存配置」才会生效。',
          '恢复默认参数', { type: 'warning', confirmButtonText: '重置', cancelButtonText: '取消' }
        ).then(() => {
          Object.assign(this.cfg, {
            provider: 'DeepSeek', base_url: 'https://api.deepseek.com/v1', model: 'deepseek-chat',
            temperature: 0.7, max_tokens: 1200
          });
          this.$refs.form && this.$refs.form.clearValidate();
        }).catch(() => {});
      }
    }
  }
});
