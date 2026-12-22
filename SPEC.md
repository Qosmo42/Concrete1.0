# SPEC.md — agent-wechat ↔ OneBot v11（NapCat 级伪装）桥接层

## 1. 目标与核心原则
- **目标**：在 Windows 上用 Python 写一个轻量桥接程序（Bridge），底层通过 HTTP + SSE 事件流对接开源微信客户端 **`agent-wechat`**（`http://127.0.0.1:6174/v1`），上层通过反向 WebSocket（`ws://127.0.0.1:6199/ws`）对接 AstrBot。
- **核心理念（是你兼容插件，而不是插件兼容你）**：
  - 让 AstrBot 和基于 **NapCat / QQ OneBot v11** 写的各类插件，把微信当成一个“特殊的 QQ / QQ 群”，零改动直接兼容。
- **绝对红线**：
  1. 只调用 `agent-wechat` 官方提供的本地 HTTP API 与 SSE 事件流；禁止反编译微信、DLL/内存 Hook、UIA（`wxauto`/模拟键鼠/剪贴板）。
  2. 遇到微信不支持或暂未处理的消息类型（视频号、转账、拍一拍等），打日志安全跳过，绝不崩溃、不断开 WebSocket。
  3. 核心协议翻译层必须与真实 HTTP 客户端解耦（抽象 `WeChatBackend` 接口），确保第 2 步可完全离线用假数据（Mock）跑通全部自动测试。

## 2. NapCat 级 OneBot v11 伪装规范

### 2.1 纯数字 ID 映射（物理分号段，永不撞号）
- `self_id`：固定正整数（默认 `3800000001`），绑定当前 `agent-wechat` 登录账号。
- `user_id`：个人微信 ID 映射为正整数（从 `1000000001` 起步）。
- `group_id`：微信群 ID（`@chatroom`）映射为独立号段正整数（从 `2000000001` 起步），与 `user_id` 物理隔离。
- `message_id`：SQLite `msg_map.id` 自增正整数（绝不直接把微信长字符串 ID 塞给 OneBot）。

### 2.2 上报事件必填字段（补齐 QQ 插件常读字段，防 KeyError）
- **连接与心跳**：连上 `ws://127.0.0.1:6199/ws` 时带 `X-Self-ID` 请求头，上报 `meta_event`（`lifecycle/connect` + 定时 `heartbeat`），断线自动重连。
- **私聊消息**：`time`, `self_id`, `post_type: "message"`, `message_type: "private"`, `sub_type: "friend"`, `user_id`, `message_id`, `message`（段数组）, `raw_message`（同步生成 CQ 码兼容串）, `font: 0`, `sender: {user_id, nickname, sex: "unknown", age: 0}`。
- **群聊消息**：同私聊并补齐 `message_type: "group"`, `sub_type: "normal"`, `group_id`, `sender: {user_id, nickname, card, role}`（群主填 `"owner"`，其余 `"member"`）。
- **撤回通知**：收到 `message.recalled` 时，分别转为 `notice/friend_recall` 或 `notice/group_recall`。

### 2.3 消息段双向翻译
| 段类型 | 入站（微信 → AstrBot） | 出站（AstrBot → 微信） |
|---|---|---|
| `text` | `{type:"text", data:{text}}` | 拼入文本内容 |
| `at` | 群内 `@` 成员/全体 → `{type:"at", data:{qq:"<int或all>"}}` | 查 `entity_map` 转微信真实 `@`（`all` 转全体 `@`） |
| `image` | 拉 `GET /messages/{id}/image` 落本地缓存 → `{type:"image", data:{file:"file:///...", url:"file:///..."}}` | 支持本地路径、`file://`、`base64://`（解码落盘）、`http(s)://`（下载）→ `POST /uploads` 后调 `POST /sends` |
| `reply` | 查 `msg_map` 转 `{type:"reply", data:{id:"<int>"}}` | 查 `msg_map` 取原 `wx_msg_id`，走 `agent-wechat` **微信原生引用回复** |

### 2.4 Action 兼容全集与优雅兜底
- **必接真实动作**：
  - 发消息与撤回：`send_private_msg`、`send_group_msg`、`send_msg`（带 `Idempotency-Key` 调 `POST /sends`）、`delete_msg`（调 `POST /messages/{id}/recall`）
  - 信息查询：`get_msg`、`get_login_info`、`get_friend_list`、`get_stranger_info`、`get_group_list`、`get_group_info`、`get_group_member_info`、`get_group_member_list`
  - 身份伪装与状态：`get_version_info`（返回 `app_name: "NapCat.OneBot"`, `protocol_version: "v11"`）、`get_status`（`online: true, good: true`）、`can_send_image`（`yes: true`）、`can_send_record`（`yes: false`）
- **微信无对应能力的优雅兜底**：
  - 收到 QQ 专属管理动作（如 `set_group_ban`、`set_group_whole_ban`、`set_group_kick`、`set_group_admin`、`set_group_card`、`send_like` 等）时，记一条 warning 日志并返回 `{"status":"ok","retcode":0,"data":{}}`，绝不抛错、不断 WS、不让插件崩。

## 3. SQLite 数据表设计（极简 2 张表，WAL 模式）
1. **`entity_map`（实体映射）**：`(account_id, kind, wx_id)` 主键，唯一映射 `ob_id (INTEGER)`，附带 `display_name`、`updated_at`。
2. **`msg_map`（消息映射）**：`id (INTEGER PRIMARY KEY AUTOINCREMENT)` 作为 OneBot `message_id`，唯一映射 `(account_id, wx_msg_id)`，附带 `thread_id`、`is_group`、`sender_wx_id`、`preview`、`created_at`。

## 4. 对接的 `agent-wechat` 本地 HTTP API（默认 `http://127.0.0.1:6174/v1`）
- 鉴权：除 `GET /health` 外均带 `Authorization: Bearer <TOKEN>`。
- 核心路由：`GET /v1/accounts`、`GET /v1/accounts/{a}/events/stream?newest=true`（SSE）、`GET /v1/accounts/{a}/messages/{id}`、`GET /v1/accounts/{a}/messages/{id}/image`、`POST /v1/accounts/{a}/uploads`、`POST /v1/accounts/{a}/sends`、`POST /v1/accounts/{a}/messages/{id}/recall`、`GET /v1/accounts/{a}/contacts`、`GET /v1/accounts/{a}/groups`、`GET /v1/accounts/{a}/groups/{room}/members`。
- **第 1~3 步真机实测已确认的关键协议事实（`agent-wechat v4.12.0`）**：
  - 单条消息 JSON 核心字段：`id`（`msg_...`）、`serverId`、`accountId`、`threadId`（私聊为对方 ID，群聊为 `@chatroom`）、`peerId`、`senderId`、`direction`（`incoming`/`outgoing`）、`type`（`1` 为文本、`3` 为图片、`49`+`appMessageType: 57` 为原生引用消息）、`body`（正文）、`mentions`（`{all, self, userIds}`）、`quote`（引用对象，真实入站可能仅含 `serverId`+`embeddedText` 而无 `messageId`）、`media`、`createdAt`。
  - 账号对象：`id`（`account-...`）与 `ownUsername`（`wxid_...`）分离，身份判定必须优先 `ownUsername`。
  - `POST /v1/accounts/{a}/sends`（带 `Idempotency-Key` 头，异步返回 `202 state: queued`）：
    - 文本：`{"kind":"text","threadId":"...","text":"..."}`（可附 `quote` 与互斥的 `mentions: {"userIds":[...]}` 或 `{"all":true}`）；轮询 `GET /sends/{id}` 获取投影后的 `localMessageId` 与 `serverId`（允许延迟投影兜底 `srv:{serverId}`）。
    - 图片：`POST /uploads`（`multipart/form-data`，字段名 `file`，按魔数识别 `.png`/`.jpg`/`.gif`/`.webp`）→ `POST /sends` `{"kind":"image","threadId":"...","sourceId":"<upload_id>"}`；轮询 `GET /media-jobs/{id}` 取 `result.messageIds[0]` 与 `serverMessageId`。
    - 文件：`POST /uploads` → `POST /sends` `{"kind":"file","threadId":"...","sourceId":"<upload_id>"}`。
    - 链接卡片：`POST /sends` `{"kind":"share","threadId":"...","url":"...","title":"...","description":...,"thumbnailUrl":...}`。
  - 历史消息：`GET /v1/accounts/{a}/threads/{room}/messages?limit=N`。
  - 入站图片回退：`GET /messages/{id}/image` 返回 `404 media_not_cached` 时，自动回退 `GET /messages/{id}/media` 下载 `state == "available"` 的 `contentUrl`。
  - `filehelper` 特性：微信端发给 `filehelper` 的消息为 `direction: "outgoing"` 且 `senderId == ownUsername`，桥接层通过 60s 自发指纹 + `serverId` 双重防回环区分用户发言与机器人回复，并将 `filehelper` 映射为独立好友 `user_id`（绝不填 `self_id`）。

## 5. 自动化测试验收清单（18 项，全离线）
1. **SSE 入站去重与 ID 隔离**（`test_01`）：同一 `message.committed` 推送两次仅上报 1 次；`user_id`/`group_id`/`message_id` 均为正整数且号段不冲突。
2. **私聊/群聊文本与原生引用**（`test_02`）：入站含引用时生成 `reply` 段与完整 `sender`/`raw_message`；出站带 `reply` 段时正确传递原 `wx_msg_id` 与非空 `Idempotency-Key`。
3. **群真 `@` 双向闭环**（`test_03`）：入站 `@all` 与 `@成员` 转为 `at` 段（`qq` 统一为 `str`）；出站 `at` 段正确映射为微信 `@` 目标，未命中时安全降级不崩。
4. **图片收发闭环**（`test_04`）：入站拉 `/image` 落本地并上报合法 `file://`；出站支持 `base64://`、本地路径、`file://`、`http(s)://`，先调 `/uploads` 再调 `/sends`。
5. **撤回闭环**（`test_05`）：`delete_msg` 命中 `/recall`（缺 `serverId` 时自动补查）；入站 `message.recalled` 转为 `group_recall` / `friend_recall` 通知。
6. **查询接口与持久化**（`test_06`）：`get_login_info`、`get_friend_list`、`get_group_list`、`get_group_member_list`、`get_msg`、`get_version_info` 响应合规，重启后 SQLite 映射不漂移。
7. **兜底动作与未知类型不崩**（`test_07`）：连续调用 `set_group_ban`/`send_like` 等或收到未知微信消息类型时，WS 不断连、无未捕获异常。
8. **断线重连**（`test_08`）：Mock HTTP 503 抖动或反 WS 断开后自动重连，SSE 携带 `after`/`Last-Event-ID` 续接正常不重复上报。
9. **真机兼容回归（`test_09` ~ `test_13`）**：白名单硬隔离与 `filehelper` 自发防回环、`type=49/appMessageType=57` 与 `srv:` 历史引用兜底、`meme_manager` 动图魔数嗅探 + 合并转发、`202 queued` 轮询 + `/media` 404 回退、`accepted` 延迟投影与 `serverId` 去重。
10. **OneBot v11 全生态插件兼容（`test_14` ~ `test_16`）**：P0/P1/P2 全部高频 Action 合规返回结构、全消息段（`face`/`mface`/`share`/`file`/`markdown`/`json`/`music`/`contact`/`dice`/`rps`/`record`/`video`/`poke`）适配与降级、`send_forward_msg`→`get_forward_msg`、`get_image`/`get_file`/`get_*_msg_history`。
11. **Web GUI 与访问策略热更新（`test_17` ~ `test_18`）**：访问策略优先级（黑名单 > `filehelper` 沙盒 > 群/私聊独立模式与白名单）、管理口令鉴权、Token 脱敏、无需重启热切换白名单、实时抓包流、一键自检与群成员信息兜底。

## 6. 内置 Web GUI 管理控制台规范（MIT 开源项目形态）
- 默认地址：`http://127.0.0.1:6188`（`aiohttp` 单依赖托管零构建单页 `wechat_onebot/webui/index.html`，局域网开放支持 `--web-token` / `WECHAT_ONEBOT_WEB_TOKEN` 鉴权）。
- 配置文件：`data/config.json`（原子写盘，含 `config` 与 `policy` 两部分；已加入 `.gitignore` 绝不入库）。
- 四大页面：总览与一键自检、群聊/私聊黑白名单可视化勾选与沙盒总开关（热生效）、WebSocket 实时抓包日志、配置与账号脱敏管理。
