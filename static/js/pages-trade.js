/* 供货登记 + 采购意向（含 AI 功能入口与一键回填） */
PAGES.push(crudPage({
  path: 'supplies', title: '供货登记', icon: 'supplies', api: '/api/supplies',
  roles: ['admin', 'farmer'],  // 菜单/路由仅管理员+农户；采购商无货源管理功能
  writeRoles: ['admin', 'farmer'],  // 农户管理自己的货源；采购商只读在售；归属与审核由后端强制
  searchPh: '产品名称',
  exportName: '供货登记',
  filters: [{ key: 'status', ph: '全部状态', options: ['待审核', '在售', '已下架'].map(v => ({ label: v, value: v })) }],
  opWidth: 330,
  rowActions: [
    { label: () => '🤖定价', roles: ['admin', 'farmer'],
      fn: (row, ctx) => ctx.doAi('/api/ai/price', { supplyId: row.id }, '🤖 AI 智能定价参考 · ' + row.productName, [
        { label: '💰 采纳建议价', fn: (content, c) => {
            let mid = '';
            const m = content.match(/([0-9]+(?:\.[0-9]+)?)\s*[~～\-—至]\s*([0-9]+(?:\.[0-9]+)?)/);
            if (m) mid = ((parseFloat(m[1]) + parseFloat(m[2])) / 2).toFixed(2);
            ElementPlus.ElMessageBox.prompt(
              '根据 AI 建议区间，请确认「' + row.productName + '」的新报价（元/' + row.unit + '）：',
              '采纳 AI 建议价', { inputValue: mid || String(row.price),
                confirmButtonText: '更新报价', cancelButtonText: '取消' }).then(({ value }) => {
              const n = Number(value);
              if (!n || n <= 0) { ElementPlus.ElMessage.warning('请输入大于 0 的数字'); return; }
              App.post('/api/supplies/' + row.id, { id: row.id, price: n }).then(r => {
                if (App.ok(r)) { ElementPlus.ElMessage.success('报价已更新为 ¥' + n + '/' + row.unit); c.aiDlg = false; c.load(); }
                else ElementPlus.ElMessage.error(r.msg || '保存失败'); });
            }).catch(() => {}); } }
      ]) },
    { label: () => '✍️文案', roles: ['admin', 'farmer'],
      fn: (row, ctx) => ctx.doAi('/api/ai/copy', { supplyId: row.id }, '✍️ AI 带货文案 · ' + row.productName, [
        { label: '✔ 填入产品描述', fn: (content, c) => {
            App.post('/api/supplies/' + row.id, { id: row.id, description: content }).then(r => {
              if (App.ok(r)) { ElementPlus.ElMessage.success('AI 文案已填入产品描述'); c.aiDlg = false; c.load(); }
              else ElementPlus.ElMessage.error(r.msg || '保存失败'); }); } }
      ]) },
    { label: () => '🎯匹配意向', roles: ['admin', 'farmer'],
      fn: (row, ctx) => ctx.doAi('/api/ai/match-supply', { supplyId: row.id }, '🎯 AI 匹配采购意向 · ' + row.productName) },
    { label: r => r.status === '待审核' ? '✔上架' : (r.status === '在售' ? '⬇下架' : '↺上架'),
      type: 'warning', roles: ['admin'],
      fn: (row, ctx) => {
        const st = row.status === '在售' ? '已下架' : '在售';
        App.post('/api/supplies/' + row.id + '/audit', { status: st }).then(r => {
          if (App.ok(r)) { ElementPlus.ElMessage.success(r.msg); ctx.load(); }
          else ElementPlus.ElMessage.error(r.msg); }); } }
  ],
  columns: [
    { prop: 'productName', label: '产品名称', minW: 150 },
    { prop: 'farmerName', label: '农户', width: 85 },
    { prop: 'categoryName', label: '品类', width: 95 },
    { prop: 'originName', label: '产地', minW: 130 },
    { prop: 'quantity', label: '数量', width: 85, fmt: r => r.quantity + ' ' + r.unit },
    { prop: 'price', label: '报价', width: 90, fmt: r => '¥' + r.price + '/' + r.unit, cls: () => 'txt-ok' },
    { prop: 'qualityGrade', label: '等级', width: 70 },
    { prop: 'harvestDate', label: '采收日期', width: 105 },
    { prop: 'status', label: '状态', width: 80, tag: true }],
  opts: [
    { key: 'farmer_id', url: '/api/farmers', label: 'name', value: 'id' },
    { key: 'category_id', url: '/api/categories/all', label: 'name', value: 'id' },
    { key: 'origin_id', url: '/api/origins/all', label: 'name', value: 'id' }],
  fields: [
    { key: 'farmer_id', label: '所属农户', type: 'select', required: true, roles: ['admin'] },
    { key: 'category_id', label: '产品品类', type: 'select', required: true },
    { key: 'origin_id', label: '产地', type: 'select' },
    { key: 'product_name', label: '产品名称', required: true },
    { key: 'quantity', label: '供货数量', type: 'number' },
    { key: 'unit', label: '计量单位', ph: '斤 / 箱 / 枚' },
    { key: 'price', label: '报价(元)', type: 'number', precision: 2 },
    { key: 'quality_grade', label: '品质等级', type: 'select', options: ['特级', '一级', '二级'].map(v => ({ label: v, value: v })) },
    { key: 'harvestDate', label: '采收日期', type: 'date' },
    { key: 'status', label: '状态', type: 'select', roles: ['admin'],
      options: ['待审核', '在售', '已下架'].map(v => ({ label: v, value: v })) },
    { key: 'description', label: '产品描述', type: 'textarea', ph: '可点击列表中的「AI文案」自动生成并一键填入' }],
  toForm: r => ({ id: r.id, farmer_id: r.farmerId, category_id: r.categoryId, origin_id: r.originId,
    product_name: r.productName, quantity: r.quantity, unit: r.unit, price: r.price,
    quality_grade: r.qualityGrade, harvestDate: r.harvestDate, status: r.status,
    description: r.description })
}));

PAGES.push(crudPage({
  path: 'intentions', title: '采购意向', icon: 'intentions', api: '/api/intentions',
  roles: ['admin', 'buyer'],  // 菜单/路由仅管理员+采购商；农户无采购功能
  writeRoles: ['admin', 'buyer'],  // 采购商管理自己发布的意向；农户只读求购行情
  searchPh: '采购商 / 单位 / 关键词',
  exportName: '采购意向',
  filters: [{ key: 'status', ph: '全部状态', options: ['求购中', '已成交', '已关闭'].map(v => ({ label: v, value: v })) }],
  opWidth: 190,
  rowActions: [
    { label: () => '✨智能匹配', roles: ['admin', 'buyer'], fn: (row, ctx) => ctx.doAi('/api/ai/match', { intentionId: row.id },
      '✨ AI 供需智能匹配 · ' + (row.company || row.buyerName)) }
  ],
  columns: [
    { prop: 'buyerName', label: '采购商', width: 100 },
    { prop: 'company', label: '采购单位', minW: 150 },
    { prop: 'categoryName', label: '意向品类', width: 95 },
    { prop: 'keyword', label: '关键词', width: 95 },
    { prop: 'quantity', label: '需求数量', width: 95 },
    { prop: 'expectedPrice', label: '期望价', width: 90, fmt: r => r.expectedPrice ? '¥' + r.expectedPrice : '面议' },
    { prop: 'deadline', label: '截止日期', width: 105 },
    { prop: 'contact', label: '联系方式', width: 125 },
    { prop: 'status', label: '状态', width: 85, tag: true }],
  opts: [{ key: 'category_id', url: '/api/categories/all', label: 'name', value: 'id' }],
  fields: [
    { key: 'buyer_name', label: '采购商/联系人', required: true, roles: ['admin'] },
    { key: 'company', label: '采购单位' },
    { key: 'category_id', label: '意向品类', type: 'select', required: true },
    { key: 'keyword', label: '产品关键词' },
    { key: 'quantity', label: '需求数量', type: 'number' },
    { key: 'expected_price', label: '期望单价', type: 'number', precision: 2 },
    { key: 'deadline', label: '截止日期', type: 'date' },
    { key: 'contact', label: '联系方式' },
    { key: 'status', label: '状态', type: 'select', roles: ['admin'],
      options: ['求购中', '已成交', '已关闭'].map(v => ({ label: v, value: v })) },
    { key: 'remark', label: '其他要求', type: 'textarea' }],
  toForm: r => ({ id: r.id, buyer_name: r.buyerName, company: r.company, category_id: r.categoryId,
    keyword: r.keyword, quantity: r.quantity, expected_price: r.expectedPrice,
    deadline: r.deadline, contact: r.contact, status: r.status, remark: r.remark })
}));
