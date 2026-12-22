---
name: fl-studio-compose
description: Use the local fl-agent CLI to inspect and control Windows FL Studio, develop complete multi-genre arrangements, work with local samples and native plugins, and iterate from human listening feedback. Use for FL production tasks, not unrelated DAWs or generic music questions.
---

# FL Studio 作曲与后台制作

## 首先确认工具能做到什么

1. 执行 `fl-agent session list`、`fl-agent capabilities`；明确目标 PID。
2. 不用 `session start --project` 来替换已经运行的会话。已有 FL 时普通启动会返回 EXISTING_FL_SESSION；`--independent` 当前只允许无工程参数的启动，而且必须等待 attachment_verified。新 PID 存活不代表 Python／后台连接就绪，SESSION_NOT_READY 不能视作成功，也不要不停重启。具体见 [CLI 实操](references/cli-workflow.md)。
3. 使用 `fl-agent session attach --pid PID` 建立版本校验过的后台连接，再读 `fl-agent project scene --pid PID`。
4. 查询结果的 `coverage` 和能力表的 `implementation`、`verification`。**当前 0.3.1 仍是部分能力 alpha，不是完整 DAW 控制器**：原生音符读写、Sampler 音频加载、自带 generator 加载和已有 Playlist 片段的数据编辑已实现；新建／删除片段、普通用户工程保存、FL 渲染、专用编辑工具仍未通过。project.save 仅允许专用 fixtures，禁止绕过这个防护。任务需要这些功能时先报告具体阻塞，不操作一半后再冒充完成。
5. 不使用 computer-use、模拟鼠标键盘、快捷键或前台窗口操作补缺口；不把外部合成的 WAV 当作 FL 渲染。

## 创作约定

- 需求模糊时先问用途、风格、情绪、长度和参考方向。确认关键方向后自主制作，不把每个和弦、参数都变成审批点。
- 读取原工程，保留其创作意图；默认允许直接编辑和保存，不强制副本。工程保存能力尚未实现时明确说明，不能说已经保存。
- FL 自带工具、本地安装素材与配置的用户素材可用；第三方插件适配、在线素材下载、购买和硬件输入录音不在范围内。
- 完成整曲初稿后让人类试听，再根据反馈迭代。音乐好不好由人类判断，不接评分模型，不把频谱或响度达标称为审美通过。
- 乐理是理解音乐效果的工具，不是强制校验器。可以有意突破规则，但不要把操作错误解释成艺术选择。

## 按任务加载参考

- 调性、和声、旋律、声部与动机：[写作](references/composition.md)
- 鼓组、律动、段落发展与完整结构：[节奏与编曲](references/arrangement.md)
- 风格差异、电子／流行／摇滚／嘻哈／影视配器：[风格](references/styles.md)
- 自带音色、采样、合成、分层与低频：[声音](references/sound-design.md)
- 路由、动态、空间、侧链、母带与分轨：[混音与交付](references/mixing.md)
- 原生音符读写、指纹与步进事件：[音符操作](references/notes.md)
- 索引、参数单位、命令、故障与能力边界：[CLI 实操](references/cli-workflow.md)
- 把人类反馈落实为修改：[反馈迭代](references/revision.md)
- 版本差异与按需查证：[来源](references/sources.md)

## 制作闭环

需求 → 工程和资源检查 → 音乐设计 → 选音色／写作／编曲 → 自动化／混音 → 技术检查 → 工程、试听、母带和分轨 → 人类反馈修改。

每一步先确认所需后台能力。必要能力不可用就报告阻塞，不用短循环代替整曲，不把 API 请求成功当成保存重开成功。可用部分遵循 CLI 的执行后状态回验；含乱码的原生名称不猜测、不按损坏名称修改目标。

## 保存失败与恢复
原生保存研究曾使 FL 退出；不要将直接底层 serializer 当可用接口。后续完整 workflow 只在 fixtures 内验证，普通工程仍被防护拒绝。自动备份保留在 FL 用户 Projects/Backup；工作区 artifacts/recovery 是副本，不保证包含崩溃之前的所有改动。不要擅自覆盖这些文件或把失败记录删掉。

带文件路径启动曾把测试工程转发到原 PID；已恢复 recovery 文件并核实 native filename/dirty。不要把 Python STARTUPINFO 上任意添加的 lpDesktop 属性当作真正隔离，当前发布版不采用这一实验。独立冷启动仍未通过完整就绪验收；详情留在工程 artifacts，不靠前台操作或另一个连接器补齐。
