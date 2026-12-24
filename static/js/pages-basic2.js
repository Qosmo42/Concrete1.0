/* 农产品品类 + 产地信息 */
PAGES.push(crudPage({
  path: 'categories', title: '农产品品类', icon: 'categories', api: '/api/categories',
  writeRoles: ['admin'],  // 基础字典全员可查，维护仅管理员
  roles: ['admin'],  // 菜单/路由仅管理员
  searchPh: '品类名称',
  exportName: '农产品品类',
  columns: [
    { prop: 'name', label: '品类名称', minW: 120 },
    { prop: 'unit', label: '计量单位', width: 90 },
    { prop: 'refPriceLow', label: '参考价下限', width: 100 },
    { prop: 'refPriceHigh', label: '参考价上限', width: 100 },
    { prop: 'storage', label: '储存方式', width: 110 },
    { prop: 'description', label: '品类介绍', minW: 200 }],
  fields: [
    { key: 'name', label: '品类名称', required: true },
    { key: 'unit', label: '计量单位', ph: '如：斤、箱、枚' },
    { key: 'ref_price_low', label: '参考价下限', type: 'number', precision: 2 },
    { key: 'ref_price_high', label: '参考价上限', type: 'number', precision: 2 },
    { key: 'storage', label: '储存方式' },
    { key: 'description', label: '品类介绍', type: 'textarea' }],
  toForm: r => ({ id: r.id, name: r.name, unit: r.unit, ref_price_low: r.refPriceLow,
    ref_price_high: r.refPriceHigh, storage: r.storage, description: r.description })
}));

PAGES.push(crudPage({
  path: 'origins', title: '产地信息', icon: 'origins', api: '/api/origins',
  roles: ['admin'],  // 字典维护仅管理员菜单
  writeRoles: ['admin'],
  searchPh: '产地名称 / 区域',
  exportName: '产地信息',
  columns: [
    { prop: 'name', label: '产地/基地名称', minW: 150 },
    { prop: 'region', label: '所属区域', minW: 120 },
    { prop: 'area', label: '面积(亩)', width: 90 },
    { prop: 'features', label: '气候土壤特点', minW: 200 },
    { prop: 'cert', label: '认证情况', width: 100, tag: true },
    { prop: 'contact', label: '负责人', width: 150 }],
  fields: [
    { key: 'name', label: '产地名称', required: true },
    { key: 'region', label: '所属区域', required: true },
    { key: 'area', label: '基地面积(亩)', type: 'number', precision: 1 },
    { key: 'cert', label: '认证情况', type: 'select', options: ['无公害', '绿色食品', '有机认证', '地理标志'].map(v => ({ label: v, value: v })) },
    { key: 'contact', label: '负责人及电话' },
    { key: 'features', label: '气候土壤特点', type: 'textarea' }],
  toForm: r => ({ id: r.id, name: r.name, region: r.region, area: r.area,
    cert: r.cert, contact: r.contact, features: r.features })
}));
