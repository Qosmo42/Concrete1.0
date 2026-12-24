# 用 ego lite 跑 boss-job-agent

ego lite 是一个给 AI agent 用的浏览器。用它跑这个 skill，比用 Chrome 省三件事：不用另外登录 BOSS，不用装 Node，agent 干活时也不占你正在用的标签页。

## 为什么推荐 ego lite

| | ego lite | Chrome |
|---|---|---|
| BOSS 登录 | 用你平时在 ego lite 里登录着的那个账号 | Chrome 不让调试默认配置，要单独开一个配置目录，再登录一次 |
| Node | ego lite 自带，不用装 | 要自己装 Node 22 以上 |
| 会不会打扰你 | agent 在单独的工作区里开页面，你的标签页不动 | agent 操作的就是那个 Chrome 窗口 |
| 你想接手 | 工作区交到你手上时，agent 停下等你，不会抢回去 | 要自己停掉命令 |
| 适用系统 | macOS；Windows 版是 beta，本项目没在 Windows 上测过 | macOS、Windows、Linux |

BOSS 只认真实的鼠标点击，网页脚本模拟的点击发不出消息。两种浏览器都是通过浏览器的输入层点，这一点上没有区别。

## 三步配好

**1. 安装 ego lite。** 到 [lite.ego.app](https://lite.ego.app) 下载，Apple Silicon、Intel 和 Windows 各有一个安装包。打开安装后，终端里会多出一个 `ego-browser` 命令。检查一下：

```bash
ego-browser --version
```

能打印出版本号就装好了。

**2. 在 ego lite 里登录 BOSS。** 两种办法选一种：

- 打开 ego lite，进 [zhipin.com](https://www.zhipin.com)，用 BOSS 直聘 App 扫码登录；
- 或者把 Chrome 的浏览数据导进来，省掉重新登录（导完打开 zhipin.com 看一眼，没登录上就再扫一次码）：

  ```bash
  ego-browser import list                                  # 看看能导哪些
  ego-browser import --browser chrome --profile Default    # 导入 Chrome 的默认配置
  ```

**3. 对 agent 说「帮我投 BOSS」。** 第一次运行时 agent 会帮你生成 `~/.boss-job-agent/profile.json`，浏览器默认就是 ego lite，不用改。它会先运行 `preflight` 检查登录，返回 `{"ok": true}` 就可以开始了。

## 有多个 ego 配置时

ego lite 和 Chrome 一样可以有多个配置（多个用户）。如果登录 BOSS 的不是默认那个，先列出全部配置：

```bash
ego-browser nodejs -e 'console.log(await profiles())'
```

找到登录了 BOSS 的那个，把它的 `id` 填进 `~/.boss-job-agent/profile.json`：

```json
"browser": { "driver": "ego", "egoProfileId": "Profile 1" }
```

## 跑起来是什么样

- agent 在一个叫 `boss-job-agent` 的工作区里打开 BOSS 页面，你可以在 ego lite 里看着它扫列表、读 JD、发消息。
- 每天的数据都写在 `~/.boss-job-agent/runs/<日期>/`，中途关掉也能接着跑。
- 工作区在你手上时（ego lite 显示由你控制），agent 的命令会报 `user-control` 并停下，不会抢回去；你用完交回给它再继续。
- 一天的活干完，agent 运行 `close` 关掉工作区。

## 碰到问题

| 看到什么 | 怎么办 |
|---|---|
| `ego-browser not found` | ego lite 没装，或者终端找不到它：重开一个终端再试；还不行就看 `~/.local/bin/ego-browser` 在不在 |
| `login` | BOSS 登录过期了：在 ego lite 里重新扫码，再说一次「接着投」 |
| `risk` 或 `risk-today` | 碰到了 BOSS 的验证页：自己在 ego lite 里把验证做完，当天别再跑，第二天自动放行 |
| `user-control` | 工作区在你手上：用完交回给 agent 就行 |

还是想用 Chrome？按 [`src/drivers/chrome.js`](../src/drivers/chrome.js) 开头的说明启动，再把 `profile.json` 里的 `browser.driver` 改成 `"chrome"`。
