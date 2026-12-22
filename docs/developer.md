# 接入和扩展

Core 的入口在 packages/core/src/index.ts。可以导入包并检查模板列表。XML 解析依赖 DOMParser 和 XMLSerializer，请在浏览器客户端初始化。模板通过 newScoreXml(kind, measures) 创建，长度 1 至 1,000 小节。和弦谱默认 16 小节，每拍预置休止符，其他模板默认 8 小节。

|需求|API|
|---|---|
|读取和校验|ScoreDocument.fromXML、partsList、measuresList、allNotes、validate|
|谱头和结构|setScoreInfo、setStyle、insertMeasure、setMeasureTime、setTime|
|音符编辑|insertNote、setPitch、setDuration、toggleOrnament、setLyric、deleteNote|
|命令历史|History.execute、undo、redo、clear、canUndo、canRedo|
|持久化|toXML、ScoreDocument.fromXML|

命令由文档创建，在对应文档的 History 上执行。更换文档后清空旧历史。ID 仅用于当前打开的文档，重新解析时应重新获取对象。保留原始文件。不要把外部 XML 渲染成 HTML。

序列化沿用宿主项目的 data-* 扩展和历史记号标识。编辑时保留标识的大小写与层次，能读回标识不代表界面有对应图形。断音、重音和保持音写入 [articulations](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/articulations/)，装饰音通过 [ornaments](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/ornaments/) 处理。输出含扩展，不承诺完整 MusicXML XSD 合规。清理扩展前应评估信息损失。

React 组件导入方式见 [React 快速接入](../packages/react/README.md)。initialXml 只在挂载时读取。onChange 接收 XML 字符串，绑定后每次修改都会序列化。onSave 由宿主实现，返回 Promise 时等待完成。宿主负责防止未保存退出、权限和数据持久化。样式以 .sf 为根，支持通过 CSS 自定义 --accent 与 --tint。

用户自定义界面可直接消费 Core。新增适配器避免引入 UI 依赖。样式、渲染、音频、下载逻辑由上层实现。当前还未发布布局插件接口。

使用 History.subscribe 监听成功执行的命令、撤销、重做和历史清空。事件包含 action、label、depth、canRedo，不传递完整 XML。订阅者应避免在回调中直接修改历史。

```ts
const stop = history.subscribe(event => {
  console.log(event.action, event.depth)
})
history.execute(score.setScoreInfo({title: '练习页'}))
stop()
```

## Studio 全屏接入

参见 [Studio 示例](../packages/studio/README.md)。组件使用全屏样式和窗口键盘事件，建议每页挂载一个实例。宿主按文档 ID 设置 React key。未指定 initialNotation 时按首个声部选择。onChange 接收修改后的 XML。Studio 的 onSave 支持同步函数或 Promise<void>。失败时抛错或拒绝 Promise。保存未完成时阻止重复提交，若期间文档发生变化，返回或新建操作会中止。宿主自行防护刷新和关闭浏览器。详见[授权与可选统计](licensing.md)。onClose 与 onNew 分别处理返回和新建。readOnly 仅供预览，权限校验由宿主负责。

工作台在打开曲谱时异步加载 Studio 和 CSS。体积报告见 artifacts/studio-budget.json，初始 JS 统计静态依赖并排除 React，样式、异步脚本和 WOFF2 单独计算。Studio JS 和 CSS 的 gzip 预算分别为 220,000 和 25,000 字节。宿主需要允许构建工具发布字体和异步资源。

## 原生页面与 Vue 等宿主

[接口索引](http://127.0.0.1:5188/?developers#api)由构建脚本读取当前版本类型声明生成。纯数据编辑只需 Core。需要完整渲染时使用 Studio 的 `/render` 子入口，另装 React 19、React DOM 19，导入一次 Studio CSS。下面的函数用于生成静态图像。

```ts
import { renderScoreSvg } from '@voxsplit/score-studio/render'
import '@voxsplit/score-studio/style.css'

export async function preview(xml: string, image: HTMLImageElement) {
  const result = await renderScoreSvg(xml)
  const url = URL.createObjectURL(new Blob([result.xml], { type: 'image/svg+xml' }))
  image.src = url
  return () => URL.revokeObjectURL(url)
}
```

该入口使用 Studio 的只读预览和导出管线，返回整张长画布，单位为 CSS 像素。它在浏览器中短暂挂载一个不可交互的视图，完成后释放。不要把未知来源的 SVG 字符串作为页面 HTML 插入。更新图片或卸载页面时调用返回的清理函数。

需要编辑时，在页面加载后调用 `mountStudio(container, options)`。容器须已插入 DOM 且为空。用 `await editor.snapshot()` 导出挂载实例的当前谱面，离开时调用 `editor.destroy()`。重复销毁安全。换文档时先保存、销毁再挂载。React 应用直接使用 Studio 组件，避免在 React 生命周期内再次同步挂载。使用 Next.js 等有服务端渲染的框架时，在浏览器端动态加载。其他框架的适配需在目标项目实测。

| 参数 | 行为 |
|---|---|
| initialXml、onClose | 必填。挂载时解析 XML，返回时调用宿主回调 |
| onSave、onChange | 保存接收完整 XML，可返回 Promise。变更回调会序列化当前文档，大谱避免同步写远端 |
| onImport、onNew | 由宿主分配新文档 ID。离开前先等待保存成功 |
| initialPartId、initialNotation | 指定初始声部与简谱、五线谱或 TAB 视图。默认从首个声部推断谱式 |
| featureConfig、entitlements | 控制工具可用性，服务端另做业务授权检查 |
| readOnly | 以预览方式打开。不要用它作为后端权限控制 |
| productId、onUsage | 两者均提供时启用宿主统计回调，参见[授权说明](licensing.md) |

同页面的两个实例已测试分别读取 SVG、输入标题、快捷键保存和销毁。工具栏和浮层仍基于视口尺寸；音频、全屏、键盘配置及同源浏览器存储可能共享。要求完全隔离时每个实例使用单独页面，另行管理各自的存储和音频。修改默认快捷键前请确认宿主编辑区焦点。

### 升级与回滚

每次升级先备份原始 MusicXML 和包含精确包版本的锁文件。Core、React Lite、Studio 保持相同版本，使用三份新包在副本里打开旧稿、修改、保存，再用原版本回读。回滚先恢复锁文件和旧包，保留新版 XML 的独立副本，遇到不能识别的字段时从备份恢复。浏览器谱库继续使用原存储键。预发布期间新增格式和接口仍可能变化。

从本地 alpha.0 到 alpha.1 的验证命令为 `npm run test:migration`，需要 artifacts 中保留两个版本的 Core 安装包。覆盖 15 种模板，每种 12 小节，比对标题、谱种、速度、声部名称和谱式、小节数、行距及音量。未包含所有真实用户文档。独立项目接入另用 `npm run test:consumer` 检查三份包说明里的示例。
