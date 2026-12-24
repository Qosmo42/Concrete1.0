/* 订单记录 + 库存管理 */
PAGES.push(crudPage({
  path: 'orders', title: '订单记录', icon: 'orders', api: '/api/orders',
  writeRoles: ['admin'],  // 订单登记与状态流转仅管理员；农户/采购商只读相关订单
  searchPh: '订单号 / 采购方 / 产品',
  exportName: '订单记录',
  filters: [{ key: 'status', ph: '全部状态',
    options: ['待确认', '已发货', '已完成', '已取消'].map(v => ({ label: v, value: v })) }],
  opWidth: 250,
  rowActions: [
    { label: r => r.status === '待确认' ? '🚚确认发货' : '', type: 'warning', roles: ['admin'],
      fn: (row, ctx) => ctx.setStatus(row, '已发货') },
    { label: r => r.status === '已发货' ? '✔完成' : '', type: 'success', roles: ['admin'],
      fn: (row, ctx) => ctx.setStatus(row, '已完成') },
    { label: r => r.status === '待确认' ? '✖取消' : '', type: 'danger', roles: ['admin'],
      fn: (row, ctx) => ctx.setStatus(row, '已取消') }
  ],
  columns: [
    { prop: 'orderNo', label: '订单编号', width: 160 },
    { prop: 'productName', label: '产品', minW: 140 },
    { prop: 'buyerName', label: '采购方', width: 110 },
    { prop: 'quantity', label: '数量', width: 90, fmt: r => r.quantity + ' ' + r.unit },
    { prop: 'unitPrice', label: '单价', width: 90, fmt: r => '¥' + r.unitPrice },
    { prop: 'totalAmount', label: '总金额', width: 110, fmt: r => App.fmtMoney(r.totalAmount), cls: () => 'txt-ok' },
    { prop: 'orderDate', label: '下单日期', width: 105 },
    { prop: 'status', label: '状态', width: 85, tag: true }],
  opts: [
    { key: 'supply_id', url: '/api/supplies/all', params: { status: '在售' },
      label: 'productName', value: 'id',
      labelFn: x => x.productName + '（' + x.farmerName + ' · ¥' + x.price + '/' + x.unit + '）' },
    { key: 'intention_id', url: '/api/intentions', label: 'company', value: 'id',
      labelFn: x => (x.company || x.buyerName) + '（' + x.categoryName + ' · ' + x.status + '）' }],
  fields: [
    { key: 'supply_id', label: '关联货源', type: 'select', ph: '选择后自动带出产品与单位' },
    { key: 'intention_id', label: '关联意向', type: 'select', ph: '可选；订单完成后自动联动为已成交' },
    { key: 'buyer_name', label: '采购方', required: true },
    { key: 'product_name', label: '产品名称' },
    { key: 'quantity', label: '成交数量', type: 'number' },
    { key: 'unit', label: '单位', ph: '斤 / 箱 / 枚' },
    { key: 'unit_price', label: '成交单价', type: 'number', precision: 2 },
    { key: 'orderDate', label: '下单日期', type: 'date' },
    { key: 'status', label: '状态', type: 'select', options: ['待确认', '已发货', '已完成', '已取消'].map(v => ({ label: v, value: v })) },
    { key: 'remark', label: '备注', type: 'textarea' }],
  toForm: r => ({ id: r.id, supply_id: r.supplyId, intention_id: r.intentionId,
    buyer_name: r.buyerName, product_name: r.productName, quantity: r.quantity, unit: r.unit,
    unit_price: r.unitPrice, orderDate: r.orderDate, status: r.status, remark: r.remark }),
  methods: {
    setStatus(row, st) {
      const tips = { '已发货': '确认发货后将自动按成交数量扣减库存', '已完成': '确认完成后关联采购意向将自动置为「已成交」' };
      const doIt = () => App.post('/api/orders/' + row.id + '/status', { status: st }).then(r => {
        if (App.ok(r)) { ElementPlus.ElMessage.success(r.msg); this.load(); }
        else ElementPlus.ElMessage.error(r.msg); });
      if (tips[st]) {
        ElementPlus.ElMessageBox.confirm(tips[st], '订单操作确认', { type: 'warning',
          confirmButtonText: '确定', cancelButtonText: '再想想' }).then(doIt).catch(() => {});
      } else doIt();
    }
  }
}));

PAGES.push(crudPage({
  path: 'inventory', title: '库存管理', icon: 'inventory', api: '/api/inventory',
  roles: ['admin'],  // 库存台账仅管理员
  searchPh: '产品名称',
  noDelete: true,
  exportName: '库存台账',
  filters: [{ key: 'low', ph: '全部库存', options: [{ label: '仅看预警库存', value: '1' }] }],
  opWidth: 230,
  rowActions: [
    { label: () => '📥入库', type: 'success',
      fn: (row, ctx) => ctx.adjust(row, 1) },
    { label: () => '📤出库', type: 'warning',
      fn: (row, ctx) => ctx.adjust(row, -1) }
  ],
  columns: [
    { prop: 'productName', label: '产品名称', minW: 150 },
    { prop: 'categoryName', label: '品类', width: 100 },
    { prop: 'warehouse', label: '仓库位置', minW: 120 },
    { prop: 'currentQty', label: '当前库存', width: 120,
      fmt: r => r.currentQty + ' ' + r.unit + (r.low ? ' ⚠️' : ''), cls: r => r.low ? 'txt-low' : 'txt-ok' },
    { prop: 'warnQty', label: '预警阈值', width: 95 },
    { prop: 'updatedAt', label: '更新时间', width: 150 }],
  fields: [
    { key: 'warehouse', label: '仓库位置' },
    { key: 'warn_qty', label: '预警阈值', type: 'number', precision: 1 }],
  toForm: r => ({ id: r.id, warehouse: r.warehouse, warn_qty: r.warnQty }),
  methods: {
    adjust(row, sign) {
      ElementPlus.ElMessageBox.prompt(
        '产品【' + row.productName + '】当前库存 ' + row.currentQty + ' ' + row.unit +
        '，请输入本次' + (sign > 0 ? '入库' : '出库') + '数量：',
        sign > 0 ? '📥 库存入库' : '📤 库存出库', { inputValue: '100' }).then(({ value }) => {
        const n = Number(value);
        if (!n || n <= 0) { ElementPlus.ElMessage.warning('请输入大于 0 的数字'); return; }
        App.post('/api/inventory/' + row.id + '/adjust', { delta: sign * n }).then(r => {
          if (App.ok(r)) { ElementPlus.ElMessage.success(r.msg); this.load(); }
          else ElementPlus.ElMessage.error(r.msg); });
      }).catch(() => {}); }
  }
}));
