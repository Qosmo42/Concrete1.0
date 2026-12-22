# D20 客户端自动化报告

日期：2026-08-21

## 版本

| 仓库/组件 | 提交 |
| --- | --- |
| knowledge-vault | `30f798c7ab8bab7937fe85abcd288cc69b6257b1` |
| OpenAvatarChat | `84f19a8da28cc01bd2ad8a5add98117bc058725e` |
| WebUI | `a04fa954c12e557b4b38fd9af012fad0f3b6e94d` |

## 实际执行结果

| 检查 | 实际结果 |
| --- | --- |
| `client/npm.cmd test` | 13 文件、58 测试通过 |
| `client/npm.cmd run build` | 通过 |
| `src-tauri/cargo test` | 26 测试通过 |
| `src-tauri/cargo check` | 通过 |
| WebUI `corepack pnpm test` | 23 测试通过 |
| WebUI `corepack pnpm run typecheck` | 通过 |
| WebUI `corepack pnpm run build` | 通过 |

WebUI 测试覆盖回答音频下载校验、自动播放拦截与恢复、LAM 帧校验、旧轮次隔离、两轮连续播放、主动停止、麦克风 Voice QA 轮次、无可靠知识、授权失效和 USB 阻断。

真实 MiMo、授权 LAM 资源、浏览器声音输出和硬件 USB 拔出不属于本次自动化结果；缺少相应外部环境时不得标记通过。
