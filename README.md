# dsh-compaction-tuning

为 [DeepSeek Harness](https://github.com/deepseek-ai/DeepSeek-Harness)（DSH）提供按会话（per-session）的上下文压缩调优。

## 功能介绍

DSH 会在会话的 token 用量达到阈值时（默认为模型上下文窗口的 80%）自动压缩其上下文，并使用内置的摘要指令。这两个设置都是全局的：阈值只能按 provider/model 覆盖，而摘要指令是一个硬编码的常量。本插件在不修改你现有 DSH 安装的前提下，为这两项增加了按会话控制的能力：

- **自动阈值** —— 为单个会话降低（或提高）触发比例；未设置覆盖的会话保持系统默认值。
- **摘要指令** —— 为某个会话替换内置的压缩提示词；留空则使用系统默认值。
- **自动压缩开关** —— 关闭自动压缩，使会话仅在显式执行 `/compact` 时才进行压缩。
- **上下文清理** —— 在每次请求前剥离助手的推理块（reasoning blocks）并压缩过大的工具返回结果，使同样的 16% 保留预算能够容纳更多消息（已保存的会话不受影响）。
- **立即压缩** —— 对一个打开的会话按自动策略执行一次压缩（裁剪过大的工具输出，原样保留最近约 16% 的内容，仅压缩较早的平衡区间）。

设置保存在 `$DSH_HOME/compaction-tuning.json` 中。删除该文件会将一切恢复为系统默认值。只有你配置的会话会受到影响。

## 配置

安装插件后，在 DSH 中打开 **Settings > 上下文压缩 / Context compaction**。在左侧选择一个会话，然后调整其自动压缩开关、上下文清理开关、触发阈值和摘要指令。使用 **Save** 应用更改，使用 **Clear this session / Clear all** 恢复默认值。实现细节和已知限制请参见 [docs/DETAIL.md](docs/DETAIL.md)。

## 在其它电脑上安装

将此文件夹复制到目标机器的 DSH profile 插件目录，或使用下面的方法之一。

### 1. DSH 插件面板（从本地文件夹安装）

1. 打开 **DSH Plugins panel > Add plugin**。
2. 选择 **select this folder**，并选中本插件的根文件夹（即包含 `package.json` 的那个文件夹）。
3. 启用插件；设置区域会出现在 **Settings > 上下文压缩 / Context compaction** 下。

### 2. npm / GitHub spec

通过 GitHub spec 安装，例如：

```
github:vghhghkff/dsh-compaction-tuning
```

### 3. 复制到 DSH profile 插件目录

将整个文件夹复制到你的 DSH profile 插件目录（与其它 profile 插件所在的位置相同），然后重启或重新加载 DSH，以便插件被发现。该文件夹的根目录必须包含 `package.json`。

## 许可协议

MIT —— 参见 [LICENSE](LICENSE)。
