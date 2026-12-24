# Antigravity 与 Codex 协作

## 分工

- Antigravity 主导交互、调研、分析、决策和复审，保留全部原生工具。
- 实时问题排查、全网搜索、文档核对、轻量只读命令和日志查询由 Antigravity 直接做。
- 方案探索、归因分析、画图、极小改动、文案和前端微调也由 Antigravity 直接做。
- 中大型代码改造、核心业务或高风险逻辑实现、架构重构交给 codex-bridge。
- 需要独立对抗审计、方案挑刺、漏洞或边界排查时，委托 Codex 只读复审。
- 大规模实验、重型计算或长程压测交给 Codex。用户要求通宵或长程运行时传 `effort="persistent"`。
- 需严格审计和验收的发布或用户已确认的高风险执行，按授权范围委托 Codex。

## 复用会话

- 调用 `run`、`wait`、`status`、`cancel` 时，`session_key` 一律取自 `<user_information>` 的 `Conversation ID`。
- 保持 `new_thread=false`，仅用户明确要求新开时改为 `true`。只读任务传 `mode="readonly"`。
- `run` 返回后立即向用户附上 [查看 Codex 会话](codex://threads/<thread_id>)，填入实际 ID。
- 随即调用 `wait(session_key=...)` 等待后台回传。已运行的任务继续等待，避免重复启动。
- 若摘要被截断且有 `output_path`，主动用 `read_file` 阅读全文后再判断。
- 用 `status` 查看进度。`cancel` 只中断当前任务，已完成的操作不会撤销。

## 用户明确要求「落地并上线」时

1. 调用 `run(mode="write")`，交代完整方案、上下文、授权范围、工作目录和本次验证级别。
   要求 Codex 先独立复审，遇重大问题停下报告，否则本地实现与验证，暂不 commit 或 push。
   非核心、UI、文案、观测或小工具改动只做语法或导入检查，不新增单测。
   核心业务、安全或关键状态机改动只补关键不变量的最小回归用例，复用真实样本和已有测试。
2. Antigravity 用原生只读工具 `git status`、`git diff`、`read_file` 独立检查实际改动、逻辑漏洞和边界条件。
   发现低价值文案断言、脆弱 Mock、复杂 Fake 或多余碎片测试文件，退回精简。
3. 有问题用同一 `session_key` 再次 `run` 修正并复审。通过后在同一会话调用 `run(mode="write")`。
   要求按 Git 和部署规范完成 commit → push → 部署 → 验收。目标工作区脏、有冲突或需 merge/rebase 即停。
   优先轻量只读自检真实配置与状态加载、服务健康、错误日志和只读接口，最后由 Antigravity 汇总结果。

用户仅要求本地落地时止于本地。不可逆或未授权的生产写操作先由 Antigravity 给出计划并确认一次。
同一授权两端不重复询问。关键写操作回执不明时停止并核实，禁止重试。
