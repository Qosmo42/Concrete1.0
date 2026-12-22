# CLI 实操与故障边界

所有普通结果默认 JSON。检查 `ok`、`warnings`、`error` 和真实读回值，不能只看退出码。
`--json` 提供输入参数，不是“启用 JSON 输出”。也可 `--input file.json` 或 `--input -` 读取 UTF-8 JSON。

## 连接与现状
```powershell
fl-agent session list
fl-agent doctor --pid 1234
fl-agent session attach --pid 1234
fl-agent capabilities --pid 1234
fl-agent project scene --pid 1234
```
索引约定：channel/mixer/plugin parameter 从 0 起；Master=0；mixer slot 为 0..9；Pattern/Playlist track 从 1 起。不要依据视觉编号自行减两次。
Scene 不是完整工程 dump。其 coverage 表示摘要包含什么；音符应另用 `notes.read`，已有 clips 用 `playlist.clips` 独立读取；新建／删除 clips 和 automation 仍不可用。Pattern 长度原生单位尚未完全验证，不能当 ticks。

## 启动与会话保护
```powershell
# 已有 FL：显式连接，而不是用 launcher 打开另一个工程。
fl-agent session attach --pid 1234
# 如确实需要新的空白进程：没有 --project；默认以不激活方式最小化启动。
fl-agent session start --independent --timeout 90
```
普通启动遇到任何已有 FL PID 时会在创建进程之前拒绝；独立启动与工程路径不可合用。FL 的 filename launch 可能转发到现有工程，不能作为 project.open 的替代。
读取启动结果 `state=ready`、`attachment_verified`、新 PID 和原生 project readback。`project_open_verified` 为 false 不代表工程打开成功。记录包含创建时间身份，不能单凭 PID 对失败进程做关闭／重试。
冷启动实测仍存在 Python 未初始化的阻塞；超时返回 SESSION_NOT_READY，并保留 PID／session_record，不自动终止、重注入或转接到旧 PID。需要原生初始化闭环，不能借助另一个 MCP 服务让它看起来可独立工作。
`session detach` 不是 FL 工程关闭。自动新建／打开／关闭、普通保存与渲染未通过时不要承诺最终交付。

## 原生保存容器
`project.save` 仍受 fixture-only 限制，不能对普通工程绕过。客户端先完整检查原生 ZIP、CRC、Windows 路径／大小／重名与已有素材，再发布；保留 `.flp.native.zip` 和 FL 原始工程数据，不改写事件。
发布失败可能留下已发布资源，错误会报告它们；先检查，不删掉容器、不把部分输出认作完整保存。此路径需要同盘硬链接支持，失败时不使用覆盖式复制降级。

## 参数与局部编辑
```powershell
fl-agent channel list --pid 1234
fl-agent channel set --pid 1234 --json '{"index":0,"expected_name":"Bass","values":{"volume":0.7,"pan":0.0}}'
fl-agent mixer get --pid 1234 --json '{"index":0}'
fl-agent plugin parameters --pid 1234 --json '{"kind":"mixer","index":0,"slot":0}'
fl-agent plugin parameter set --pid 1234 --json '{"kind":"mixer","index":0,"slot":0,"parameter":0,"value":0.5}'
```
这些值是 normalized，不是 dB/Hz/ms。读取参数名称与 display，再决定目标。插件可能量化返回值；读回不同不应被忽略。
`expected_name` 是可选的乐观校验，不是持久对象 ID。名称损坏、重复或可能发生重排时，先重新读状态。现阶段无法保证所有手工重排都被识别。

## 批量与取消
输入示例：
```json
{"steps":[{"operation":"channel.list","args":{}},{"operation":"transport.status","args":{}}]}
```
```powershell
fl-agent batch validate --input task.json
fl-agent batch run --pid 1234 --input task.json --async
fl-agent job status JOB_UUID
fl-agent job cancel JOB_UUID
```
先完成参数与能力预检查；批次默认遇错停止，不承诺回滚。取消是“当前操作结束后停止”，不是强制中断 FL 的宿主调用。
超时／断连／worker 中断可能已部分执行；先读取实际状态，不自动重放。请求 ID 的宿主去重缓存有界且不跨 FL 重启，不是永久 exactly-once 保证。

## 卸载与版本
后台桥接不修改 FL 二进制；内部方法按精确文件指纹校验。新 FL 版本出现时，不使用旧偏移继续写。
`session detach` 移除桥接工作线程和 hook，不关闭 FL；为避免不安全卸载，DLL 可保留映射到 FL 退出。卸载遇到锁定文件应报告 pending，不杀进程。

## 无法继续时
明确说出所需 operation、implementation、版本、失败请求和已经修改的内容。不要把接口缺失归咎于音乐质量；不要偷偷采用 GUI 自动化、外部 DAW 或另一个不可独立分发的连接器。
