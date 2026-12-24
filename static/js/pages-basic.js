/* 农户档案管理 */
PAGES.push(crudPage({
  path: 'farmers', title: '农户档案', icon: 'farmers', api: '/api/farmers',
  roles: ['admin'],  // 档案管理仅管理员；农户/采购商不出现该菜单
  writeRoles: ['admin'],  // 全员可查（身份证/一卡通已脱敏），增删改仅管理员
  searchPh: '姓名 / 村组 / 县区 / 主营产品',
  exportName: '农户档案',
  columns: [
    { prop: 'name', label: '姓名', width: 90 },
    { prop: 'gender', label: '性别', width: 60 },
    { prop: 'age', label: '年龄', width: 60 },
    { prop: 'phone', label: '联系电话', width: 125 },
    { prop: 'village', label: '所在村组', minW: 110 },
    { prop: 'county', label: '县区/乡镇', minW: 120 },
    { prop: 'mainCrop', label: '主营农产品', minW: 105 },
    { prop: 'plantArea', label: '面积(亩)', width: 85 },
    { prop: 'status', label: '状态', width: 76, tag: true }],
  fields: [
    { key: 'name', label: '姓名', required: true },
    { key: 'gender', label: '性别', type: 'select', options: [{ label: '男', value: '男' }, { label: '女', value: '女' }] },
    { key: 'age', label: '年龄', type: 'number' },
    { key: 'phone', label: '联系电话' },
    { key: 'id_card', label: '身份证号', ph: '选填' },
    { key: 'village', label: '所在村组', required: true },
    { key: 'county', label: '县区/乡镇', required: true },
    { key: 'main_crop', label: '主营农产品' },
    { key: 'plant_area', label: '种植面积(亩)', type: 'number', precision: 1 },
    { key: 'bank_account', label: '一卡通号', ph: '选填' },
    { key: 'status', label: '状态', type: 'select', options: [{ label: '正常', value: '正常' }, { label: '停用', value: '停用' }] },
    { key: 'remark', label: '备注', type: 'textarea' }],
  toForm: r => ({ id: r.id, name: r.name, gender: r.gender, age: r.age, phone: r.phone,
    id_card: r.idCard, village: r.village, county: r.county, main_crop: r.mainCrop,
    plant_area: r.plantArea, bank_account: r.bankAccount, status: r.status, remark: r.remark })
}));
