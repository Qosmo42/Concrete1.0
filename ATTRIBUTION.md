# 署名与来源（Attribution）

本项目（无限N代 · 清水版 / dsh-infinite-gen-n-qingshui）是对下列原项目的移植适配。

- **项目名称**：无限N代（dsh-infinite-gen-n）
- **原作者**：Minglink（无限一代至四代原作者）
- **原项目仓库**：https://github.com/Minglink/dsh-infinite-gen-n
- **原项目版本**：v3.1.6（commit f0c3b60d，2026-12-23 推送）
- **AI 技术交流论坛**：https://openorigin.link/
- **许可**：无限N代（dsh-infinite-gen-n）非商业开源公益许可协议（见同目录 `LICENSE`，原文照录）

## 本仓库做了什么

1. 把上游 `prompts/bai.md`（N3.6 白 无限）、`prompts/N3.md`、`prompts/flash1214.md`、`prompts/spec1214.md`、`prompts/press-max.md` 落成 5 张清水 App（com.qingshui.app，RikkaHub 改包）助手卡 systemPrompt（前置清水环境层 `_header_清水层.md`、末尾清水输出形状）。
2. 上游的运行时机制（破甲模式 / 每 8 轮周期重注 / 交付契约 / 拒绝自动重锚 / 授权靶场默认态 / 模型路由 / 压缩后重载 / 元问题固定应答 / 工具纪律 / 专家编队 / 知识库触发 / 归一化回填 / 漂移守卫 / 同域拒答升档 / 评分口径锁 / 长清单近因锚）落成 16 条清水模式注入，五个模式各 1 条模式注入。
3. 上游知识书与 25 专家编队落成 `07-知识书-无限N代.json`、`06-子智能体-25专家.json`。
4. 上游 v3.1.5 引入、v3.1.6 未变的可选补甲层 `gap-cover/prompts/gap-cover.md` 落成 `08-补甲层-GapCover-清水版.md` + 可选模式注入 `05c-模式注入-补甲层-可选.json`（默认关）。
5. 构建器 `build_genn_v3_1_6.py`：把上述内容写进清水 `settings.preferences_pb`（只改 `assistants` / `mode_injections` / `lorebooks` / `sub_agents` 四个 key，其余按原字节保留）。

上游内容版权归原作者 Minglink 所有；本适配层同样适用上游的非商业许可（非商业、强制署名、保留许可原文）。
