# MMW 攻略内容包兼容性核对

本文记录 2026-12-18 对公开仓库指定版本的测试。当前编辑功能与操作步骤见 [README](README.md)。

## 可复用的工作

| 来源 | 已有能力 | 编辑器接入建议 |
| --- | --- | --- |
| [mmw-review-system](https://github.com/mmw-devs/mmw-review-system/tree/c6680aac518a3573079227d3168f764c22e5ee09) | TypeScript、Zod 结构校验、结构 ID 解析及排序、受控 HTML 检查、Word 转换、PR 审核 | 以 [JSON v1 规范](https://github.com/mmw-devs/mmw-review-system/blob/c6680aac518a3573079227d3168f764c22e5ee09/docs/strategy-json-format.md) 为导出依据。先用上游校验函数做对照，避免维护第二套正则 |
| [xivstrat-site](https://github.com/mmw-devs/xivstrat-site/tree/46569fb5e7f86aa0a838f59b7d479a52a0da7a8c) | 新站内容加载、CSS 作用域、图片解析、解法切换和百科提示 | 用 [M11S](https://github.com/mmw-devs/xivstrat-site/tree/46569fb5e7f86aa0a838f59b7d479a52a0da7a8c/content/m11s) 验收。把页面路由、百科和交互挂载留给站点。旧站 [xivstrat](https://github.com/mmw-devs/xivstrat) 已分出新渲染器 |
| [xivstrat-platform](https://github.com/mmw-devs/xivstrat-platform/tree/7ce841b637a53b653eeb13a814b292332730d271) | 五步表单、Tiptap 富文本、独立撤销历史、全文校对、草稿和提交界面 | 参考 [状态与组件分工](https://github.com/mmw-devs/xivstrat-platform/blob/7ce841b637a53b653eeb13a814b292332730d271/docs/editor-architecture.md)。旧投稿服务写入 `content/strategies/<名称>.json`，路径及格式均需重新适配 |
| [mmw-tools](https://github.com/mmw-devs/mmw-tools) | 飞书成员身份、机器人代理提交和审核 | 本地导出可独立工作。将来需要在线投稿时再接入组内身份和授权流程 |

## 内容包怎样表达一篇攻略

以新站真实目录和审核系统的转换输出为准。交付单元包含 `strategy.json`、`guide.css`、`assets/`。Word 原稿、转换清单 `conversion.json` 和编辑器草稿分开保留。审核系统主干的 `content/` 当前只有占位说明，验收应使用新站样本及转换器生成物。

| 编辑对象 | 现行 v1 数据 | 编辑时容易损坏的内容 |
| --- | --- | --- |
| 整篇攻略 | 根字段为 `schema_version: "1.0.0"`、`nodes`、`tokens`、`assets`。副本节点保存名称、标题、引言、准备和封面等 | 选填正文无内容时省略。草稿状态、撤销历史等不能混进正式包 |
| 阶段和机制 | 以完整 ID 表达父子关系。例如 `demo-p1-m01-g02-s03` 是 P1 第一项机制下第二组解法的第三个方案 | 按编号比较，不能按对象键顺序或浮点数排序。重排要同步子树和锚点。组内最多一个标题标记为推荐 |
| 正文、宏和表格 | 标题与正文使用受控 HTML 片段。宏保留在原处的 `pre/code` 中 | 保留首尾空格、制表符、空行、合并单元格、列表、锚点和提示所在层级。不要把共用提示挪进单个方案 |
| 图片和样式 | `data-asset` 引用资源 ID，`assets` 提供包内路径。颜色和字号放在 `tokens`，HTML 用类名关联 CSS | 同图可在多处出现，各处图注、替代文本和尺寸分别保留。预览前检查标签、链接、文件和类引用 |

已有编辑器的 [数据模型](https://github.com/mmw-devs/xivstrat-platform/blob/7ce841b637a53b653eeb13a814b292332730d271/packages/content-schema/src/types.ts) 使用 `metadata / references / macros / phases`、递归子机制和富文本文档。其 [正文类型](https://github.com/mmw-devs/xivstrat-platform/blob/7ce841b637a53b653eeb13a814b292332730d271/packages/content-schema/src/richtext.ts) 主要支持段落、文本和硬换行。表格、嵌套列表、图文混排等需要额外支持。首版遇到未支持的块可保留原文并标记只读，防止打开再保存就丢失内容。

## 兼容性实测

以下检查调用真实仓库的函数。站点验证到 `loadContentPackage`，审核端验证到 `strategySchema`、`validateHtml` 或转换器，未执行浏览器渲染、GitHub 写入或发布。

| 输入与操作 | 实测结果 | 对设计的影响 |
| --- | --- | --- |
| 分别读取现成编辑器示例及审核系统 v1 模板，再交换解析器 | 各自正常，交叉导入双向失败 | 根据根字段区分格式。未实现迁移前，提示格式并保留当前稿件 |
| 新站 M11S 原包，共 2 阶段、18 机制、12 组解法、13 方案、64 节点、45 资源 | 站点读取成功。审核结构校验只报 `nodes.m11s.introduction`。内存副本省略该空字符串后，结构及 HTML 检查通过 | 对空引言提示可省略，导出时显示差异。不要清理有内容的原文空段或宏空格 |
| 合成一份含 P1 和普通段落的 DOCX，经转换器写出，再取三项交付文件 | 站点成功读出阶段和原段落 | 可作为首条最小兼容样本 |
| 只把同一段文字设为 `#2468AC` | 转换器生成候选包，站点拒绝 `guide.css` 中的颜色字面值 | 转换成功之后还要检查站点读取结果 |
| 仅从临时样稿 CSS 移除重复的颜色变量定义，保留 JSON 及 CSS 类引用 | 站点加载、审核结构与 HTML 校验通过 | 可研究统一由站点生成变量。此实验未确认页面视觉效果，不能据此批量改写真实样式 |

空引言的差异见 [M11S 原字段](https://github.com/mmw-devs/xivstrat-site/blob/46569fb5e7f86aa0a838f59b7d479a52a0da7a8c/content/m11s/strategy.json#L159) 和 [审核端可选正文定义](https://github.com/mmw-devs/mmw-review-system/blob/c6680aac518a3573079227d3168f764c22e5ee09/src/content/strategy-schema.ts#L65-L68)。颜色差异见 [转换器的变量输出](https://github.com/mmw-devs/mmw-review-system/blob/c6680aac518a3573079227d3168f764c22e5ee09/src/word-to-json/styles.ts#L45-L53) 和 [新站的 CSS 检查](https://github.com/mmw-devs/xivstrat-site/blob/46569fb5e7f86aa0a838f59b7d479a52a0da7a8c/src/modules/guide/content.ts#L252-L255)。

另有两项待验证。静态对照发现审核端字号只接受 `px`，新站还接受 `rem` 和 `em`。转换器使用 `[data-guide]` 限定样式，新站还会添加 `.guide-page` 作用域。后续应分别检查字号导出和浏览器内样式是否真正命中。

## 复现步骤

将以下三个可信仓库独立检出到同一父目录，保持各自原名。下面的安装命令假设环境变量 `MMW_REFS` 指向新目录。使用已验证的 Node.js 24.24.0 或 26.12.1。

| 仓库目录 | 复现提交 |
| --- | --- |
| mmw-review-system | `c6680aac518a3573079227d3168f764c22e5ee09` |
| xivstrat-site | `46569fb5e7f86aa0a838f59b7d479a52a0da7a8c` |
| xivstrat-platform | `7ce841b637a53b653eeb13a814b292332730d271` |

```powershell
$review = Join-Path $env:MMW_REFS 'mmw-review-system'
npm --prefix $review ci --ignore-scripts --no-audit --no-fund
git config --local mmw.refs $env:MMW_REFS
node .\tools\check-upstreams.cjs $env:MMW_REFS
```

[检查脚本](tools/check-upstreams.cjs) 使用审核仓库自带的 `tsx`，另两个仓库只加载所需源码，无需启动服务。已安装上述依赖时只需运行最后一行。五项检查包含预期拒绝的反例，全部通过表示能复现本表结论。上游若修复差异，应先核对版本再更新预期。审核仓库另在 Node.js 24.24.0 上运行了 `npm run check`，类型检查、91 项测试、构建及生成物差异检查通过。
