# 声分宝·乐谱 VoxSplit Score — TypeScript 与 React 网页乐谱编辑器 SDK

[English](README.md) · [中文开发文档](https://www.voxsplit.com/zh-CN/developers/score) · [接口目录](https://www.voxsplit.com/zh-CN/developers/score#api) · [编辑器使用指南](docs/editor.zh-CN.md) · [下载 v0.1.0-alpha.2](https://github.com/choui666/voxsplit-score/releases/tag/v0.1.0-alpha.2)

**VoxSplit Score** 可以为网页接入在线制谱、乐谱编辑、播放和打印功能。你可以直接嵌入支持 15 种谱型的 React 编辑器，也可以用 TypeScript 读写 MusicXML、自建输入界面，或把乐谱渲染成 SVG 用于曲谱库预览。

## 应该接入哪个包？

| 你的需求 | 推荐模块 | 能力与限制 |
| --- | --- | --- |
| 自建制谱界面、批量修改 MusicXML 文档 | [Core 编辑引擎](packages/core/README.md) | 新建、解析、校验、编辑和导出乐谱，支持命令、撤销与重做。依赖浏览器 XML DOM，无运行时包依赖，不含界面和播放器。 |
| 在音乐教学或练习页面嵌入简谱输入框 | [React Lite 轻量编辑器](packages/react/README.md) | 支持 C 调单声部简谱与功能简谱、和弦、多连音、变拍、歌词和 XML 导入导出。需要 Core 和 React 19。 |
| 完整的在线制谱工具、曲谱预览或打印 | [Studio 完整编辑器](packages/studio/README.md) | 支持全部 15 种谱型、按乐器输入、多声部、排版、播放和导出。需要 Core、React Lite、React 19 和 React DOM 19。 |

Core 与 React Lite 按 [Apache-2.0](LICENSE) 开源。Studio 及其 SVG 渲染器采用[独立源码许可](packages/studio/LICENSE)。

## 支持哪些乐谱？

| 类别 | Studio 谱型 | 常用操作 |
| --- | --- | --- |
| 简谱与和弦 | 简谱、功能简谱、和弦谱 | 数字键输入音级，逐音对齐歌词，按拍格填写和弦 |
| 五线谱与钢琴谱 | 单行五线谱、钢琴大谱表 | 虚拟钢琴输入，切换声部，调整谱号 |
| 吉他六线谱和弹拨乐 TAB | 吉他指弹谱、吉他弹唱谱、电吉他谱、尤克里里谱、贝斯谱 | 在指板上选择弦和品位，设置变调夹，添加演奏记号 |
| 鼓谱与打击乐 | 架子鼓谱、锣鼓谱、锣鼓合奏、非洲鼓谱、手碟谱 | 使用鼓垫输入，按乐器选择记号 |

工具栏会随当前谱型和乐器变化。可以[按谱型查询记号](https://www.voxsplit.com/zh-CN/developers/score#symbols)，查看可用分类、名称和标识。测试版中部分演奏法仍用文字缩写显示。

## 可以用 Studio 做什么？

- **弹唱制谱工具**。为同一段旋律添加多行歌词，拆分或合并字词，编辑和弦图，在音名与级数之间切换结构化和弦。[歌词与对位](https://www.voxsplit.com/zh-CN/developers/score#api-lyrics) · [和弦与和弦图](https://www.voxsplit.com/zh-CN/developers/score#api-chords)
- **识谱练习工具**。调整速度，使用节拍器，以合成音色试听乐谱。在支持 Web MIDI 的浏览器中，经用户授权还可以连接 MIDI 键盘录入音符。
- **乐谱排版与打印工具**。调节字体、间距和每行小节数，手动换行，在打印或导出 PDF 前检查分页效果。[谱型与排版接口](https://www.voxsplit.com/zh-CN/developers/score#api-layout)
- **在线曲谱库**。用只读模式展示整份乐谱，或用 `renderScoreSvg` 生成可缩放的 SVG 缩略图。通过 `onSave` 和 `onImport` 对接自己的存储服务。[嵌入与渲染示例](https://www.voxsplit.com/zh-CN/developers/score#render)

### 文件导入与导出

| 操作 | Studio 支持的格式 |
| --- | --- |
| 导入乐谱 | MusicXML（`.musicxml`、`.xml`）、压缩 MusicXML（`.mxl`）、MIDI（`.mid`、`.midi`）、Guitar Pro（`.gp`、`.gpx`、`.gp3`、`.gp4`、`.gp5`） |
| 导出可编辑数据 | MusicXML、MIDI |
| 打印、展示与试听 | PDF、PNG、打印、WAV 音频，通过 `@voxsplit/score-studio/render` 获取 SVG |

请仅导入可信文件，大小上限为 8 MB。格式转换可能丢失部分排版或演奏信息，其他软件也可能忽略 MusicXML 的扩展字段，请保留原稿。演示工作台的曲谱库和分享链接仅在当前浏览器的同一站点内有效。[安全说明](SECURITY.md)

## 快速接入

从 [GitHub 测试版](https://github.com/choui666/voxsplit-score/releases/tag/v0.1.0-alpha.2) 下载 `.tgz` 文件至 React 19 项目根目录。Studio 安装全部三个包，Lite 安装前两个，仅使用 Core 则只装第一个。

```sh
npm install ./voxsplit-score-core-0.1.0-alpha.2.tgz ./voxsplit-score-react-0.1.0-alpha.2.tgz ./voxsplit-score-studio-0.1.0-alpha.2.tgz
```

### 在 React 中嵌入钢琴谱编辑器

下面的组件打开一份空白钢琴大谱表，把草稿保存在浏览器中。接入业务系统时，可以将保存回调换成自己的服务。

```tsx
import Studio from '@voxsplit/score-studio'
import { newScoreXml } from '@voxsplit/score-core'
import '@voxsplit/score-studio/style.css'

export function App() {
  return <Studio initialXml={newScoreXml('grand')} initialNotation="staff"
    onSave={xml => localStorage.setItem('draft',xml)}
    onClose={() => history.back()} />
}
```

### 使用 TypeScript 编辑 MusicXML，无需 React

每个文档使用独立的 `History`。返回命令的接口需要调用 `execute` 才会修改文档。

```ts
import { ScoreDocument, History, newScoreXml } from '@voxsplit/score-core'

const score = ScoreDocument.fromXML(newScoreXml('jianpu', 8))
const history = new History()
history.execute(score.setScoreInfo({ title: '练习页' }))
history.undo()
history.redo()
const xml = score.toXML()
const reopened = ScoreDocument.fromXML(xml)
console.log(reopened.score.title)
```

[接口目录](https://www.voxsplit.com/zh-CN/developers/score#api) 按 20 个功能分类收录 188 个接口，可直接查阅[音高与移调](https://www.voxsplit.com/zh-CN/developers/score#api-pitch)、[时值与连音](https://www.voxsplit.com/zh-CN/developers/score#api-rhythm)和[声部与乐器](https://www.voxsplit.com/zh-CN/developers/score#api-parts)。

## 从源码运行工作台

使用 Node.js 24 和 npm 11，在仓库根目录执行以下命令。

```sh
npm ci
npm run dev
```

启动后打开[完整工作台](http://127.0.0.1:5188/)或[轻量简谱编辑器](http://127.0.0.1:5188/?lite)。修改源码后运行 `npm run build`，运行 `npm run demo` 可打包演示站。

macOS 使用本机 Chrome，Linux 先运行 `npx playwright install chromium`。运行 `npm test` 生成安装包并检查浏览器行为，`npm run test:consumer` 验证接入示例，`npm run test:studio` 验收工作台。跨浏览器测试请用 Playwright 安装 Firefox、WebKit 后执行 `npm run test:engines`。

[使用手册](docs/usage.md) · [开发约定](docs/developer.md) · [验收版代码迁移](docs/compatibility.md) · [升级与浏览器支持](docs/upgrade.md) · [发布清单](docs/release.md)

## 授权与商业使用

Studio 个人自用及开发测试免费。按测试版许可草案，同一生产产品连续两个完整自然月的去重月活人数均超过 1,000 人后，进入 30 天的年度授权办理宽限期。SDK 默认不自动上传用量。详见 [Studio 许可](packages/studio/LICENSE)、[授权与计量](docs/licensing.md)及[第三方声明](THIRD_PARTY_NOTICES.md)。

项目由杨树云科技（深圳）有限责任公司维护。
