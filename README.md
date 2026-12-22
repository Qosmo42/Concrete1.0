# Enhanced Chrome Apps

面向 macOS / Windows + Google Chrome 的 **0 维护增强版 `chrome://apps/` 扩展**（Manifest V3）：

- **访问 `chrome://apps/` 自动接管**：打开 `chrome://apps/`（或点击扩展图标）自动跳转到增强版应用页，同时保留顶部「原生页」按钮随时临时回到原生 `chrome://apps/`。
- **100% 实时读取（无缓存）**：通过 Chrome 原生 Native Messaging 按需调用轻量级零依赖只读脚本（无后台常驻进程、无端口、不写缓存），每次打开直接只读解析本机 Chrome Profile 的 `Sync Data/LevelDB`，精准区分 **已安装** 与 **仅同步未安装**。
- **未安装红色角标**：为所有未安装的同步应用加上醒目的红色「未安装」胶囊角标 + 红色虚线框，彻底解决黑白 Logo 灰度难区分的问题。
- **顶部悬停筛选工具栏**：支持 **全部 / 已安装 / 未安装** 实时计数切换（记忆上次选择）+ **关键词实时过滤**（按 `/` 或 `Cmd/Ctrl + K` 快捷聚焦，`Esc` 清空）+ 多 Profile 切换。
- **原生启动体验**：点击已安装应用直接启动独立 PWA 窗口（macOS 调用 `.app` Bundle，Windows 调用 `chrome_proxy.exe --app-id`）；点击未安装应用直接打开目标网页便于一键安装（`Cmd/Ctrl + 点击` 始终在新标签页打开网址）。

## 安装步骤（仅需一次，之后 0 维护）

### Windows

需要本机已安装 Python 3.8+（无第三方依赖，无需管理员权限，也无需额外系统隐私授权）：

1. 在项目目录中执行注册脚本（自动检测本机 Python 3 与扩展 ID，也可手动传入 `<Chrome扩展ID>`）：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install-host.ps1
   ```
   脚本会生成 `native-host\host.bat` 与 `native-host\com.enhanced.chromeapps.json`，并写入当前用户的注册表 `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.enhanced.chromeapps`。
2. 打开 `chrome://extensions/`，开启右上角 **开发者模式**，点击 **加载已解压的扩展程序**，选择本目录。
3. 访问 `chrome://apps/` 即可生效。

### macOS

1. 打开 `chrome://extensions/`，开启右上角 **开发者模式**，点击 **加载已解压的扩展程序**，选择本目录。
2. 访问 `chrome://apps/`，在项目目录中执行以下命令（扩展 ID 可直接从页面复制）：
   ```bash
   bash ./install-host.sh <Chrome扩展ID>
   ```
   脚本会使用系统 `clang` 与 `codesign` 本地编译并签名 `native-host/EnhancedChromeAppsHost.app`，完成 Native Messaging 注册。
3. **授予 macOS 正规数据访问权限（仅一次）**：
   - 在页面红色提示条上点击 **「在访达中显示 Host」** 和 **「打开隐私设置」**；
   - 将 `EnhancedChromeAppsHost.app` 拖入 **隐私与安全性 → 完全磁盘访问权限** 并开启开关（仅授权给该极简只读辅助应用，无需放权给整个 Chrome 或 Python）；
   - 回到页面点右上角 **刷新** 即可永久实时生效。

## 目录结构

```text
enhanced-chromeapps/
├── manifest.json                         # Manifest V3 配置
├── background/
│   └── service-worker.js                 # 拦截 chrome://apps/ 重定向与扩展图标入口
├── apps/
│   ├── apps.html                         # 增强版 Apps 启动页（含权限引导条）
│   ├── apps.css                          # 浅色/深色自适应样式 + 红色角标 + 悬浮工具栏
│   └── apps.js                           # 筛选/关键词过滤/Native Messaging 交互逻辑
├── native-host/
│   ├── launcher.c                        # macOS 极简 C 启动器（构建为签名 .app Bundle）
│   └── host.py                           # 零依赖 Python 3 只读解析器（LevelDB + Protobuf，跨平台）
├── install-host.ps1                      # Windows 一键注册 Native Messaging Host
├── install-host.sh                       # macOS 一步编译、签名并注册 Native Messaging Host
└── README.md
```
