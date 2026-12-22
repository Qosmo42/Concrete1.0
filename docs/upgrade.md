# 版本管理与支持范围

## 本地候选版本 0.1.0-alpha.1

Core 不依赖 React。React Lite 与 Studio 需要 React 19，Studio 还要求 React DOM 19。三包按相同预发布版本组合安装。发布前开发阶段可能改变接口。预发布构建不自动上传。正式稳定版本计划以主版本标记不兼容变化，并在删除已公开接口前先说明替代路径。

| 验收范围 | Chrome | Firefox | WebKit |
|---|---|---|---|
| 15 种模板，各 32 小节 SVG 标题、尺寸、可解析性和卸载 | 通过 | 通过 | 通过 |
| 双实例独立标题、快捷键保存、快照与销毁 | 通过 | 通过 | 通过 |
| 390 像素打开设置并检查溢出 | 四种模板 | 四种模板 | 四种模板 |
| 300 小节空白简谱挂载、保存并回读 | 通过 | 通过 | 通过 |
| 记号、工具栏、历史操作、PDF 与打印模拟 | 已执行专项套件 | 未作完整验收 | 未作完整验收 |

使用 Playwright 串行执行。测试机为 macOS。窄屏模板为简谱、大谱表、吉他弹唱和架子鼓。WebKit 自动化不代表完成 iOS 真机或 Safari 专项验收。未验证实体打印机、所有 MIDI 设备、所有平台字体和复杂第三方谱件。暂不承诺大型密集乐谱的交互速度。

## 升级检查

1. 保留数据库备份、原 XML、上一版安装包及锁文件。将业务保存逻辑接到 onSave 并处理异常。Ctrl 或 Command 加 S 会调用该回调。
2. 站点使用新版字体 VoxScoreSymbols.woff2。升级时同步替换 CSS 和字体，确保静态资源路径与缓存策略正确。旧字体不会随新版 SDK 分发。自定义乐谱记号要复查字形覆盖。
3. 默认不自动请求谱内外部水印。导入后如需访问图片，先确认地址来源，在排版面板单独允许。应用层另设 CSP。
4. 用原始文档的副本检查修改、保存、换页、打印和回退。在外部编辑器间交换时，保留原版 XML。对方可能删除专用 data-* 字段。
5. 回退时一起恢复包、样式、字体和锁文件。两个版本的浏览器谱库键相同，先备份本机草稿。授权后台的数据库单独管理，不随前端代码回退。

## 复测

- 运行 npm test 生成三个 tarball，再运行 npm run test:consumer 验证示例和 TypeScript。
- 运行 npx playwright install firefox webkit 安装测试引擎。macOS 使用本机 Chrome，其他环境另装 Chromium。使用 npm run test:engines 生成三份引擎报告。
- 使用 npm run test:studio 和 npm run report:studio 检查工作台、符号与排版。使用 npm run test:perf 运行本地 Chrome 限速测试，查看 artifacts/performance.json。计时从导航开始，直到设置里的首次标题变更反映在 SVG。每个谱型冷启动 10 次，标题编辑 100 次。CPU 降速 4 倍，下行速率 10 Mbps，延迟 100 ms。该测试使用压缩生产构建，不包含外部认证、网络保存或音符编辑耗时。
- 使用 npm run demo 构建演示站，检查 artifacts/dependencies.json 和站点的 NOTICES.txt，再运行 npm run preflight 对项目文件、历史和当前版本产物做规则扫描。这些检查不能代替人工资产来源、许可和安全复核。
