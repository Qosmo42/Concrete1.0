# 按需查证与来源索引

本 skill 的文字是原创决策指南，不是复制的教材／手册。陌生知识、版本差异与插件细节先查官方或原始来源，记录实际查询日期与适用版本；不能把“有链接”当作已验证。

- FL Studio 在线手册（入口）：https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/
- MIDI scripting：https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/midi_scripting.htm
- Piano Roll scripting：https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/pianoroll_scripting_api.htm
- 本机安装参考：`System/Config/Piano roll scripts/Piano roll script reference.txt`，以及自带 `.pyscript` 示例。优先对照当前安装。
- FL 插件手册：从官方手册进入具体插件页，核实参数、单位、状态和授权；不要猜页面内容。
- Open Music Theory：https://viva.pressbooks.pub/openmusictheory/ （开放乐理教材；引用／再分发时核实具体页面许可，不能整本复制进 skill）。
- Music Theory for the 21st-Century Classroom：https://musictheory.pugetsound.edu/mt21c/ （大学教材；按当前页面确认适用内容与许可）。

## 查证步骤
1. 先列出不确定问题：具体功能、乐器奏法、参数语义或版本行为。
2. 阅读对应原始资料，不只读搜索片段；区分官方手册描述与本机实测。
3. 用可用 CLI 做最小实操和状态回验。教程能解释操作，不代表后台接口已经实现。
4. 对仍未知的内容保留未知，尤其是插件单位、FL 内部 API、授权与完整工程状态。

这些入口不保证离线可访问，也不表示每个 URL 已完成本次联网验证；本地核心操作指南不依赖网络，额外查证按任务进行。
