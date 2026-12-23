/* 示例招聘计划（演示数据，可在招聘岗位页「导入招聘计划」一键写入岗位库）
 * 数据结构与 Excel 招聘计划表解析结果一致，可替换为真实计划后复用。
 */
(function (global) {
  'use strict';
  global.PLAN2026 = {
    source: '示例招聘计划.xlsx',
    sheet: '招聘计划',
    updatedAt: '2026-01-01',
    jobs: [
      {
        title: '后端开发工程师',
        dept: '数据研发中心',
        headcount: 2,
        edu: '本科及以上',
        years: 3,
        skills: ['Python', 'SQL', '微服务', '容器化'],
        jd: '【项目团队】数据研发中心\n【招聘类型】社招\n【月薪范围】15K-25K\n【岗位职责】\n1、负责业务系统后端服务的设计与开发。\n2、参与数据处理与接口性能优化。\n【任职要求】\n1、本科及以上学历，计算机相关专业。\n2、熟悉 Python 或 Java，掌握关系型数据库。',
        status: '招聘中',
        team: '数据研发中心',
        hireType: '社招',
        salary: '15K-25K',
        major: '计算机相关专业',
        owner: '招聘负责人',
        note: '',
        planNo: '1'
      },
      {
        title: 'AI 算法工程师',
        dept: '算法团队',
        headcount: 1,
        edu: '硕士及以上',
        years: 2,
        skills: ['大模型', 'RAG', 'Python', '向量检索'],
        jd: '【项目团队】算法团队\n【招聘类型】社招/校招\n【月薪范围】20K-35K\n【岗位职责】\n1、负责大模型应用方案设计与落地。\n2、负责检索增强生成链路的实现与调优。\n【任职要求】\n1、硕士及以上学历，计算机、人工智能等相关专业。\n2、熟悉主流大模型接口与向量数据库。',
        status: '招聘中',
        team: '算法团队',
        hireType: '社招/校招',
        salary: '20K-35K',
        major: '计算机、人工智能等相关专业',
        owner: '招聘负责人',
        note: '',
        planNo: '2'
      },
      {
        title: '产品经理',
        dept: '产品部',
        headcount: 1,
        edu: '本科及以上',
        years: 2,
        skills: ['需求分析', '产品设计', '数据产品'],
        jd: '【项目团队】产品部\n【招聘类型】社招\n【月薪范围】15K-22K\n【岗位职责】\n1、负责数据类产品的需求梳理与方案设计。\n2、推动跨团队协作与项目落地。\n【任职要求】\n1、本科及以上学历。\n2、具备 2 年以上数据产品相关经验。',
        status: '招聘中',
        team: '产品部',
        hireType: '社招',
        salary: '15K-22K',
        major: '不限',
        owner: '招聘负责人',
        note: '',
        planNo: '3'
      }
    ]
  };
})(window);
