# glitch — 个人桌面配置

基于 [ech678/Nyxuri](https://github.com/ech678/Nyxuri) **v3.1.0** 的个人版，跑在 CachyOS + Niri + Noctalia V5 上。
上游 `main` 后来已演进到 v4 架构，本仓库保留 v3.1.0 的 `configs/` 结构，记录我当前桌面的实际状态。

## 安装 / 恢复

```bash
git clone https://github.com/glitch-cmyk658/glitch.git ~/Nyxuri
cd ~/Nyxuri && ./install.sh
```

已有 Nyxuri 环境时，也可以用 `./install.sh install config`（或 `nyxuri install config`）只重新部署配置。

个人层统一用 `glitch` 命名（nvim 的 `lua/glitch/` 模块与 `:Glitch` 命令、Noctalia 的 `glitch_*` 模板、kitty 主题 `glitch.conf`、`nvim-glitch.sock` 等）；引擎和上游自带的 `nyxuri` 命令 / 路径保持不变，例如 `nyxuri_gtk3` / `nyxuri_gtk4` 模板键是 `nyxuri gtk` 模块写死查找的名字，所以保留。

配置里的 `/home/user` 是 Nyxuri 的占位符，部署时会自动替换成实际的 `$HOME`（覆盖 `noctalia-config.toml`、`fish_variables`、`niri/config.kdl` 和 `niri/__custom__.kdl`）。其它地方用 `~`：kitty 的 `launch` 动作和 niri 的 `spawn`（只展开命令名开头的 `~`）都会自己展开。例外是 niri 的 `environment { PATH ... }`，它的值不展开 `~`，所以 `niri/__custom__.kdl` 里 PATH 那行仍用 `/home/user` 占位符。

> 新机器装完基础配置后，接着运行 `./extras/install.sh`（见下面的「extras 安装 / 卸载」）把 `pkg-center` 插件和辅助脚本放好——顶栏配置里引用了这个本地插件。

## 顶栏、Dock 与 Noctalia 外观

### 配置文件与加载顺序

- `noctalia-config.toml`：基础配置，包含 `[bar.bar]`、Dock、桌面组件、模板注册、主题、壁纸等。
- `zz-gamut-bar__custom__.toml`：`zz-` 前缀会排在 `noctalia-config.toml` 之后加载，覆盖顶栏槽位和小组件细节；带 `__custom__` 受 Nyxuri Dunder 保护。
- `zz-gamut-look__custom__.toml`：壁纸过渡与图标着色开关。
- `~/.local/state/noctalia/settings.toml`：Noctalia 设置界面写出的 GUI override，**最后加载并覆盖上面所有文件**；仓库里的 `extras/noctalia/settings.toml` 是它的脱敏快照。当前快照里的栏参数是 `thickness=26`、`scale=1.05`、`margin_edge=2`、`margin_opposite_edge=2`；不恢复快照时，纯仓库配置是 `thickness=36`、`scale=1.1`、`margin_edge=10`、`margin_ends=14`。

### 顶栏布局

当前顶栏三段：

| 位置 | 内容 |
|---|---|
| `start` | `launcher` 启动器、`workspaces` 工作区、`group:g1`（`sysmon` + `ram` + GPU 温度胶囊组）、`active_window` 当前窗口标题 |
| `center` | `clock`（`{:%m/%d/%y %H:%M}`） |
| `end` | `pkg` 软件中心、`network`、`bluetooth`、`media`、`volume`、`tray`、`notifications`、`session` |

视觉与基础值（`noctalia-config.toml`）：

- 整条栏背景透明（`background_opacity = 0.0`、`border_width = 0.0`、`shadow = false`），按钮是胶囊样式：`capsule = true`、圆角 `80`、`capsule_opacity = 0.79`、`capsule_border = "outline_variant"`、`capsule_foreground = "secondary"`、`capsule_padding = 10`、`panel_overlap = 12`。
- 字体 `JetBrains Mono`，字重 `600`；`g1` 胶囊组内是系统监控（`glyph = "cpu"`，不做可视化）、内存（不显示图标、不做可视化）和 NVIDIA GPU 温度（`gpu_temp`，带 `GPU` 前缀，Noctalia 原生 `sysmon` 经 NVML/hwmon 读取，不做可视化；占用/显存不常显，保持顶栏紧凑），分组 `border = "outline_variant"`、`fill = "surface_container"`。
- `active_window`：图标 + 文字，`icon_size = 16`，最长 `240` 字符，标题悬停滚动，空标题不显示。
- `network`：显示标签、`vpn_status = "replace"`、不显示 VPN 标签；**左键**打开控制中心的网络页（`panel-toggle control-center network`），**右键**开关 Wi-Fi。
- `bluetooth`：始终显示标签（没有连接设备也显示）；**左键**打开控制中心蓝牙页，**右键**开关蓝牙。
- `media`：没有媒体时隐藏，标题最长 `170` 字符；`tray` 用抽屉式托盘；`volume`、`notifications`、`session` 使用 Noctalia 原生组件。
- `pkg`：本地插件 `steven/pkg-center:widget`，左键开软件中心面板，右键刷新更新状态——详见下一节。

### Dock 与图标着色

- Dock 固定在屏幕边缘自动隐藏：`auto_hide = true`、`margin_edge = 0`、`radius = 20`、`show_dots = true`、`smart_auto_hide = false`；`pinned` 顺序为 `kitty`、`wechat`、`helium`、`org.kde.plasma-systemmonitor`、`Clash Verge`、`qq`、`zettlr`。
- `zz-gamut-look__custom__.toml` 里：`[dock] colorize_icons = false`、`[shell.launcher] colorize_icons = false`，Dock 与启动器都保留应用原色图标；`extras/noctalia/settings.toml` 里窗口切换器有 `colorize_icons = true`。
- 壁纸切换过渡用 Noctalia 原生 `disc` 圆形扩张，时长 `900ms`。
- 桌面组件当前启用一个 `audio_visualizer`（64 bands，`primary`/`secondary` 配色、镜像、空闲时也显示）；旧的 `fancy_audio_visualizer` 条目只是保留在配置里，未排在 `widget_order` 中。
- 控制中心/会话/壁纸面板都是 `floating` 原生浮动样式，平时在 `top_right` 或屏幕中央；`pkg-center` 面板也使用同一套原生浮动面板壳（`floating` + `top_right`，680×720）。

### 主题与设置快照

- 壁纸取色，`wallpaper_scheme = "m3-content"`；内置回退 `Ayu`，社区色板 `One Dark Two`。Noctalia 界面语言 `zh-Hans`，设置窗口半透明。
- `extras/noctalia/settings.toml` 里还保存了：`nightlight.enabled = true`、锁屏组件开启（登录框 `login_box` + `fancy_audio_visualizer`）、窗口切换器着色、壁纸路径、插件启用列表（`noctalia/mpvpaper`、`steven/pkg-center`）以及本地插件源路径。定位坐标已清零，恢复前把 `/home/user` 替换成 `$HOME`（命令见下文）。
- 主题模板（`noctalia-config.toml` 的 `theme.templates.user`）：
  - `nyxuri_gtk3` / `nyxuri_gtk4` → `~/.config/gtk-3.0/gtk.css`、`~/.config/gtk-4.0/gtk.css`（GTK 跟随壁纸取色，`nyxuri gtk` 模块依赖这两个键名）
  - `glitch_glow` → `~/.config/niri/colors.kdl`，`post_hook` 调用 `glitch-focus-accent` 派生焦点环强调色
  - `palette` → `~/.cache/nyxuri/palette.toml`（Orbit 启动器、壁纸选择器等读取）
  - `glitch_tmux` → `~/.config/tmux/themes/noctalia.conf`，渲染后让运行中的 tmux 重载
  - `glitch_nvim` → `~/.cache/nyxuri/glitch-palette.lua`，nvim 的 `lua/glitch` 文件监视自动重涂
  - `glitch_yazi` → `~/.config/yazi/theme.toml`（重开 yazi 生效）
  - `glitch_kitty` → `~/.config/kitty/themes/glitch.conf`（光标拖尾颜色；`kitty.conf` 里 `include themes/noctalia.conf` + `include themes/glitch.conf`）
  - `nyxmellow_theme` / `nyxmellow_panel` / `nyxmellow_highlight` → fcitx5 皮肤（见下文「当前未安装」）
- Hooks：`wallpaper_changed` 调用 `wallpaper-hook.sh`（视频壁纸抽帧取色，并在 `$HOME/bin/greeter-bg` 存在时更新登录界面背景）；`theme_mode_changed` 调用 `nyxuri theme sync`。
- 插件设置：`noctalia/mpvpaper` 的 `mpv_options` 追加了 `--hwdec=auto-safe`，选择器浮动，视频壁纸目录 `~/Pictures/Wallpapers/video`。

## 软件中心（`steven/pkg-center` 图形面板）

源码在 `extras/local-plugins/pkg-center/`，是本地 Noctalia 插件（MIT，`plugin_api = 43`，作者 `steven`），包含 `service`、`panel`、`widget` 三个入口。它不是上游自带插件，需要把源码放到 `~/Projects/noctalia-plugins/pkg-center` 并在 Noctalia 里注册本地插件源后才能用。

### 怎么用

- **顶栏小组件**：显示待更新数量（待更新用主色、操作中中色、出错错误色）；左键打开/关闭软件中心面板，右键刷新更新检查。可设置项：`include_aur`（默认开启，搜索/检查更新/升级 AUR）、`glyph`（默认 `package`）、`show_count`（默认显示更新数字）、`hide_on_empty`（默认无更新不隐藏）。
- **面板**：原生浮动面板，右上角，680×720，三个标签页，顶部有刷新和关闭按钮，底部显示上一次操作的日志：
  1. **搜索**：输入关键词回车或点「搜索」，结果来自官方仓库 + AUR（`paru -Ss --limit 40 -- <q>`，没有 paru 时退回 `pacman -Ss`）。每条显示仓库/AUR 标记、名称、版本、描述、是否已安装；未安装的可以点「安装」。仓库包走 `pkexec pacman -S --needed --noconfirm ...`，AUR 包走 `paru -S --noconfirm --skipreview --sudo pkexec ...`。
  2. **更新**：检查 `paru -Qu` / `pacman -Qu`，显示待更新列表（含 AUR 标记、新旧版本、被忽略包数量）和「全部更新」按钮；全部更新走 `paru -Syu --sudo pkexec ...` 或 `pkexec pacman -Syu`。有 `pkexec` 时页面底部会出现「授权一次」按钮，用于安装可选的 polkit 规则。
  3. **已安装**：列出 `pacman -Qe`（显式安装）和 `pacman -Qm`（AUR/本地包），可输入关键词过滤，带 AUR 标记；点「卸载」后需在 6 秒内点「确认卸载」，执行 `pkexec pacman -Rns --noconfirm ...`。
- 操作进行中会在面板中显示状态/日志，并通过 Noctalia 通知结果；操作名包括安装仓库包、构建并安装 AUR、卸载、系统更新。
- 面板/服务也支持 IPC：例如 `noctalia msg plugin steven/pkg-center:panel all tab updates`（先把面板打开：`noctalia msg panel-toggle steven/pkg-center:panel`），以及 service 的 `refresh` / `search <词>` 等动作。

### 权限与依赖

- 依赖命令：`pacman`、`paru`、`pkexec`、`env`、`sh`、`install`。
- 可选 polkit 规则（`extras/local-plugins/pkg-center/polkit/49-pkg-center-pacman.rules`）：只对 `pkexec` 启动 `/usr/bin/pacman`、且属于 `wheel` 组的本地活跃会话返回 `AUTH_ADMIN_KEEP`，让整轮 pacman 事务只输一次密码；不会覆盖 AUR 的 paru 流程。可在面板点「授权一次」（内部用 `pkexec install`），或手动 `sudo install -Dm644 ... /etc/polkit-1/rules.d/49-pkg-center-pacman.rules`。
- 恢复/启用步骤见下方「extras 恢复」；`extras/noctalia/settings.toml` 已经含 `enabled = ["noctalia/mpvpaper", "steven/pkg-center"]` 和本地源路径。

## 壁纸、视频壁纸与壁纸选择器

- 壁纸目录：`~/Pictures/Wallpapers`，视频壁纸目录 `~/Pictures/Wallpapers/video`；`fill_mode = "crop"`。
- 自定义壁纸选择器 `configs/noctalia/tools/wallpaper-picker__custom__.py` + `wallpaper_picker__custom__/`：
  - `Mod+W`（`niri/__custom__.kdl` 覆盖）和 Orbit 启动器的 `Wallpapers` 条目都指向自定义版。
  - 原版基础上加了工具栏 **Add** 按钮（快捷键 **Ctrl+I**）：可多选图片/视频，导入到 Noctalia 配置的壁纸目录；不覆盖同名文件，冲突自动加 `_1`、`_2` 后缀；上次选文件的目录记在 `~/.local/state/nyxuri/wallpaper-picker-add-dir`；导入后有 toast 提示并刷新缩略图、滚动定位到新壁纸。
  - 基础目录里的 `wallpaper_picker/` 也同步了 importer、缩略图、toast 等改动；但 `Mod+W` 用的是 `__custom__` 那个独立副本。
- 视频壁纸：由官方插件 `noctalia/mpvpaper` 接管（`settings.toml` 里已启用）；`wallpaper-hook.sh` 对视频用 `ffmpeg` 抽第 1 秒帧给 Noctalia 取色；`mpvpaper-autopause` 在 niri 活跃工作区有窗口时通过插件 IPC 暂停视频壁纸，工作区清空后恢复（事件流驱动，断线回退 0.5 秒轮询，每 30 秒重申状态；日志 `~/.cache/mpvpaper-autopause.log`）。
- `configs/noctalia/wallpaper-hook.sh` 末尾还会尝试执行 `$HOME/bin/greeter-bg --hook` 更新登录界面背景；这个脚本不在仓库里（见「当前未安装」）。

## 划词翻译（Orbit Translate）

- 源码在 `configs/noctalia/tools/orbit-translate.py` + `orbit_translate/`，从 [WALKERKILLER/orbit-translate](https://github.com/WALKERKILLER/orbit-translate) 的最新 main 收进来（原生于 Nyxuri v4 的 Noctalia 工具，2026-12-21 移植回来）。
- **`Alt+E`**：`binds.kdl` → `shell-action.sh translate` → 读取 Wayland PRIMARY 选区，在指针下方弹出 M3 浮窗，多渠道并行展示译文。
- **`Alt+Shift+E`**：读普通剪贴板（部分 PDF 阅读器不写 PRIMARY），直接带 `--clipboard`。
- **`Alt+T` / `Alt+Shift+T`**：全屏 / 框选翻译。截图（`grim` / `slurp`+`grim`）→ `~/bin/ocr`（`chi_sim+eng`）→ 同一个翻译浮窗；屏幕模式默认 `source=auto`、最多 1200 字，框选按 Esc 取消。
- 终端入口：`orbit-translate.py --screen | --region | --text-file PATH | --clipboard`；`--source / --target / --max-chars` 可覆盖配置。
- 配置 `~/.config/noctalia/tools/orbit-translate__custom__.toml`（仓库带模板，Dunder 保护）：默认启用免 Key 的 MyMemory、DeepL 免费、Yandex（`en → zh-CN`，并行 3 路）；更多渠道在 Orbit › System Tools › Translate（或 `orbit-translate.py --settings`）里开关。
- 一次性进程，零常驻、不缓存译文；色调读 `~/.cache/nyxuri/palette.toml`（Noctalia 生成），读不到用内置色。
- 浮窗操作：左键拖标题栏移动，拖右/下边缘或右下角调整大小（光标会变），保留 `Super+左键` 移动、`Super+右键` 任意处缩放。
- 依赖：`python-gobject`、`gtk3`、`gtk-layer-shell`、`wl-clipboard`（本机已装，`configs/noctalia/.module.toml` 已声明）；屏幕翻译还要 `grim`、`slurp` 和 `extras/bin/ocr`（`extras/install.sh` 装到 `~/bin/ocr`）。`orbit-translate.py --check-deps` 可自检。

## OCR（`~/bin/ocr`）

- 仓库 `extras/bin/ocr`（`extras/install.sh` 装到 `~/bin/ocr`）：通用 OCR，图片（PNG/JPEG/WebP/BMP/TIFF/GIF/HEIC/AVIF 等，`-` 读 stdin）与 PDF（文本层优先，扫描页 `pdftoppm` + `tesseract`）；支持 `--lang`（默认 `chi_sim+eng`）、`--psm`、`--mode auto|text|ocr`、`--pages`、`--dpi`、`--json`、`-o`。退出码：0 有文本、2 参数/文件/依赖错误、3 识别不出文本。
- 语言数据优先 `~/.local/share/dsh-pdf-ocr/tessdata/`（与 DSH `pdf_read` 共用），回退 `/usr/share/tessdata`；不落持久缓存。
- 桌面入口：`Alt+T` 全屏翻译、`Alt+Shift+T` 框选翻译（链路 `orbit-translate.py --screen/--region` → `ocr`）。详见 `llms-wiki/ocr.md` 与 `llms-wiki/orbit-translate.md`。

## niri 桌面

### 快捷键（个人改动）

- **Vim 风格焦点**：`Mod+H/J/K/L` = 左/下/上/右，方向键保留（`Mod+Left/Right/Down/Up`）。
- **窗口/列搬运**：`Mod+Shift+H/J/K/L` 精准移动，`Mod+Ctrl+H/J/K/L` 智能跨屏/跨工作区；方向键组合同理保留。
- **锁屏**挪到 `Mod+Alt+L`（原来 `Mod+L` 让给 Vim 的右）。
- **`Mod+O`** 开关 Noctalia 控制中心。
- **`Mod+Shift+V`** 开始/停止 `wf-recorder` 录屏（60fps、ultrafast、输出 `~/Videos/rec-YYYY-MM-DD-HHMMSS.mp4`，带通知）。
- **`Mod+E`** 用 Bennu 打开文件管理器（覆盖原本的 Nautilus）。
- **`Mod+W`** 打开自定义壁纸选择器（覆盖原本的壁纸选择器）。
- **`Mod+Shift+S` / `Print`** 用 Babry 截图；`Ctrl+Print` 整屏；原有 niri 原生 `Alt+Print` 窗口截图保留作后备。
- **`Alt+E`** 划词翻译：选中文字后按，在指针下方弹出译文浮窗；`Alt+Shift+E` 翻译普通剪贴板（给不写 PRIMARY 选区的软件用）。
- **`Alt+T` / `Alt+Shift+T`** 全屏 / 框选翻译：OCR 后复用同一个译文浮窗。
- **`Mod+Alt+N`** NoteE 随手记浮窗（`notee quick --root ~/notes`，写完按 `Mod+Q` 关窗后弹合集选择）；**`Mod+Alt+T`** 打开 NoteE TUI（`kitty --class notee-tui` 运行 `notee tui --root ~/notes`）。
- 上游保留的入口：`Mod+Tab` 概览、`Mod+Return` kitty、`Mod+R` 启动器、`Mod+A` / 鼠标侧键 Orbit 星环、`Mod+Grave` Scratchpad、`Mod+N` 护眼、`Mod+I` 设置、`Mod+V` 剪贴板、`Mod+Slash` 快捷键提示。

### 窗口规则与其它

- 普通 `kitty` 和 `nvim-desktop` 默认最大化（`open-maximized true`），`Mod+F` 可还原成 50% 栏宽。
- KuroCat（AUR `kurocat-pet-bin`）浮动贴右下角（24, 24）、不抢焦点；`~/.config/kuro-cat-pet/settings.json` 里的 `scale` 控制猫的大小。
- NoteE 随手记 / 合集选择浮窗（`notee-quick`、`notee-quick-pick`）和 `notee-tui` 最大化规则在 `__custom__.kdl`。
- 概览背景暖黑遮罩 `#1b110d99`，阴影 `#140a0790`，tab/insert 指示用琥珀色（`__custom__.kdl`）。
- `monitor.kdl` 为内置 `eDP-2`（Hybrid MUX 下；ASUS 天选 Air FA401UM）设置 1.7 缩放（2560×1600）。
- `input__custom__.kdl`：关闭热角，键盘 numlock，触摸板 tap / 自然滚动 / `dwt` / `dwtp`，鼠标 `accel-speed -0.72`。
- 启动项：`session-shell.sh`、`fcitx5 -d`、`toggle-eyecare.sh --sync`、`mpvpaper-autopause`；截图库存 `~/Pictures/Screenshots/`。
- `nvim-open`（已收录到 `extras/bin/`）把文件送到运行中 nvim 的 `$XDG_RUNTIME_DIR/nvim-glitch.sock`，没有实例则开新的 `kitty --app-id nvim-desktop nvim`；对应桌面项在 `extras/applications/nvim-remote.desktop`。

### 形态系统、护眼与焦点环

- 形态素材在 `configs/niri/__forms__/`：
  - `effects/`：`normal.kdl`、`eyecare.kdl`、`xray-blur.kdl`
  - `glow/`：`default.kdl`、`glow.kdl`、`glow-material-you.kdl`
  - `layout/`：`expressive.kdl`（圆角 16、间距 16，默认）、`compact.kdl`（圆角 12、间距 12）
- 仓库里的 `glow.kdl` → `__forms__/glow/glow-material-you.kdl`、`layout.kdl` → `__forms__/layout/expressive.kdl` 是相对软链接；`effects.kdl` 是运行时由护眼脚本创建/切换的软链接（不跟踪，Nyxuri `preserve` 列表会保留）。
- `toggle-eyecare.sh` 支持 `toggle`、`on`、`off`、`set-temp <1000-10000>`、`--sync`：开护眼时把 `effects.kdl` 指向 `eyecare.kdl`，记录之前的形态到 `.effects-form`，温度写 `eyecare_temp`（默认 5500K），用 `wlsunset` 调色温；关闭时恢复上次形态（默认 `normal.kdl`）；`--sync` 在启动时对齐状态，链接损坏会修复为 normal；有 Noctalia 时会先调用 `nightlight-disable` 释放 gamma 锁；锁文件在 `$XDG_RUNTIME_DIR/nyxuri-$UID-eyecare.lock`。
- `glitch-focus-accent`（`~/.local/bin/`，由 `glitch_glow` 模板的 `post_hook` 调用）：读取 `colors.kdl` 顶部的 `// glitch-focus-accent <primary> <background>` 标记，按主色相偏移 +12°、饱和度提到 0.75、根据背景明暗选亮度，重写 `focus-ring` 的 `active-color`。
- `niri-brightness.sh`：先调 Noctalia 的 `brightness-up/down`；若失败且当前是内屏（eDP/LVDS/DSI 或识别不到但有 backlight），退回 `brightnessctl set 5%+/-`；外屏在 Noctalia 开启 `enable_ddcutil` 时不重复操作，否则才用 `ddcutil setvcp 10 ± 10`。当前 `[brightness] enable_ddcutil = false`。

## kitty 终端

- `kitty.conf` 基础：JetBrains Mono 12、窗口 padding 5、背景透明度 0.9、隐藏标题栏、`shell fish`、`cursor_trail 1`、`cursor_shape block`。
- 智能粘贴：`Ctrl+V` 走 `~/bin/kitty-smart-paste`——剪贴板是 PNG 图片时保存到 `~/.cache/kitty-paste/` 并粘贴文件路径，否则粘贴文本（需要 kitty remote control + wl-clipboard）。
- 快捷键：`Ctrl+C` 有选区复制/否则中断，右键粘贴，`Ctrl+Backspace`/`Ctrl+Delete` 按词删除，`Ctrl+Shift+A` 全选复制，`Ctrl+A` 原样发给终端（tmux 前缀/行首）；`Ctrl+Equal/Minus/0` 调字体；`Ctrl+滚轮` 调字体。
- `__custom__.conf`：CJK 回退 Noto Sans CJK SC、不闪光标、`pixel_scroll yes`、`enabled_layouts splits`；`Alt+Shift+方向/Enter` 开新窗格，`Ctrl+Alt+方向/hjkl` 切换窗格，`Ctrl+Alt+Shift+hjkl` 交换窗格；`copy_on_select clipboard`；光标拖尾参数（`cursor_trail_decay 0.2 0.6` 等）。
- `~/bin/kitty` 包装脚本：系统 kitty 是 0.51.1 时优先用本机 `~/opt/kitty-cursor-trail` 的光标拖尾构建，否则回退 `/usr/bin/kitty`（本地构建不在仓库里）。
- 主题：`themes/noctalia.conf`（Noctalia 生成）和 `themes/glitch.conf`（光标拖尾主色）都被 `kitty.conf` include。

## fish

- 代理函数 `proxy_on` / `proxy_off` / `proxy_status`：`all_proxy` 统一改用 mixed-port `7890` 的 HTTP 地址；`NO_PROXY`/`no_proxy` 排除 `deepseek.com` 等直连。
- `eza` 别名 `ls/ll/la/lt` 并开启图标；`zoxide` 初始化；`EDITOR/VISUAL=nvim`；`MANPAGER='nvim +Man!'` 和 `MANWIDTH=999`；`~/bin` 加入 PATH；`y` 函数在退出 yazi 后停留在最后目录。
- 额外脚本：`conf.d/cuda.fish`（`/opt/cuda/bin`、`CUDA_PATH/CUDA_HOME`）、`conf.d/ls-colors.fish`（去掉刺眼目录底色）、`conf.d/welcome.fish` + `~/bin/welcome`（kitty 启动欢迎卡片，只显示一次且仅 `xterm-kitty`）。
- fisher 插件列表在 `fish_plugins`（autopair、fzf.fish）；自定义函数 `keymaps`（跳转快捷键文档）、`proj`（进 `~/Projects/program-files`）、`sessions`（调用 `~/bin/dsh-sessions`）。

## extras 里有什么

- `extras/local-plugins/pkg-center/` — 软件中心插件源码（`service.luau`、`panel.luau`、`widget.luau`、`plugin.toml`、中英文翻译）和可选 polkit 规则。
- `extras/bin/` — 配置引用的本地脚本：
  - `mpvpaper-autopause`、`record-toggle`、`kitty-smart-paste`、`kitty`、`welcome`、`ocr`、`nvim-open` → 放 `~/bin/` 或 `~/.local/bin/`（`nvim-open` 属于 `~/.local/bin/`）
  - `glitch-focus-accent` → `~/.local/bin/`
- `extras/applications/nvim-remote.desktop` — `nvim-open` 的 desktop entry，方便把文本/代码文件默认交给运行中的 nvim。
- `extras/noctalia/settings.toml` — Noctalia GUI override 快照（已脱敏路径与定位）。**它会覆盖 `noctalia-config.toml` 的同名项**：栏边距/缩放/粗细、锁屏组件、夜间模式、语言、主题、壁纸路径、插件启用和本地源等。
- `extras/config/tmux/`、`extras/config/yazi/` — 配套的 tmux / yazi 配置；配色主题文件由 Noctalia 模板自动生成。

## extras 安装 / 卸载

在仓库目录里运行（普通用户，不要加 sudo；脚本面向 Arch 系）：

```bash
./extras/install.sh                    # 核心：辅助脚本 + nvim 桌面项 + pkg-center 插件（自动注册本地插件源并启用）
./extras/install.sh --with-configs     # 再加 tmux / yazi 配置
./extras/install.sh --with-settings    # 再套用 Noctalia settings.toml 快照（重启 Noctalia 后生效）
./extras/install.sh --with-polkit      # 再装 pkg-center 的 polkit 规则（脚本里调用 sudo）
./extras/install.sh --all              # 以上三项全开
./extras/install.sh status             # 查看已记录的安装项
./extras/install.sh uninstall          # 移除装的东西、还原安装前的备份，并停用/移除脚本添加的插件源
```

- 安装前已有的文件会先移到 `~/.local/state/glitch-extras/backup/`，路径记录在 `manifest.tsv`；重复运行 install 不会覆盖最初的备份，`uninstall` 按记录还原或删除。
- 本地插件默认放在 `~/Projects/noctalia-plugins/pkg-center`（可用 `NOCTALIA_PLUGINS_DIR` 改）。Noctalia 在运行时脚本会调用 `noctalia msg plugins source add <name> path <dir>` 和 `noctalia msg plugins enable steven/pkg-center`；没运行时会打印手动命令。插件源已存在且指向同一目录时不会重复添加，名字 `local` 被占用时会改用 `glitch-local`。
- `--with-polkit` 装的是 `extras/local-plugins/pkg-center/polkit/49-pkg-center-pacman.rules`（一次密码跑完 pacman 事务；也可以在面板「更新」页点「授权一次」）。
- `--with-settings` 的快照会覆盖 `noctalia-config.toml` 的同名项（栏边距/缩放/粗细、锁屏组件、夜间模式、语言、主题、壁纸路径、插件启用和本地源等），不想覆盖就别加。
- 手动注册本地插件源时，在 `~/.local/state/noctalia/settings.toml` 的 `[plugins]` 下加入 `[[plugins.source]]`（`kind = "path"`、`location` 写插件目录的绝对路径、`name = "local"`）再启用插件。yazi 的插件依赖 `package.toml`，可用 `ya pkg install` 安装。

## 当前未安装 / 不在仓库里的东西

- **NyxMellow（fcitx5 动态皮肤）**：功能和素材都还在（`assets/fcitx5/nyxmellow/`、`nyxuri fcitx`），`noctalia-config.toml` 里也注册了 `nyxmellow_*` 模板；但当前机器还没有部署皮肤目录和 `classicui.conf`，所以实际用的是 fcitx5 默认候选框，而且 Noctalia 渲染模板时会报找不到 `~/.local/share/fcitx5/themes/nyxmellow/templates/*` 的警告。运行 `nyxuri fcitx install` 会释放素材并设置 `classicui.conf`（`Theme`/`DarkTheme=nyxmellow`），再触发渲染；`nyxuri fcitx uninstall` 可还原。当前 fcitx5 profile 用的是 `pinyin`，Rime Ice 未配置（`nyxuri fcitx status` 的 Rime 警告与皮肤本身无关）。
- **Noctalia Greeter / SDDM 登录界面**：`nyxuri greeter` 未安装；`~/bin/greeter-bg`、`~/bin/greeter-theme` 和 `/usr/share/sddm/themes/cachyos-greeter` 是另外的 SDDM 主题脚本/主题（需要 `~/bin/cachyos-look` 等），未收进本仓库；`wallpaper-hook.sh` 在 `greeter-bg` 不存在时会静默跳过。
- `~/.config/nvim`：单独维护在 [glitch-cmyk658/-LazyVim-](https://github.com/glitch-cmyk658/-LazyVim-)，包含 `lua/glitch/`、`:Glitch`、`nvim-glitch.sock`、`~/.cache/nyxuri/glitch-palette.lua` 读取等；本仓库只收录了桌面侧的 `nvim-open` 和 desktop entry。
- 壁纸图片/视频文件；KuroCat 的 `~/.config/kuro-cat-pet/settings.json`；本地 kitty 构建 `~/opt/kitty-cursor-trail`；`~/.config/fish/fish_variables`（通用变量/潜在隐私）；`~/.config/fish/functions` 里 fisher 自动生成的大量函数；各种 `.bak-*`、`__pycache__`、日志缓存。
- 系统依赖（不在仓库）：`paru`、`wf-recorder`、`wl-clipboard`、`wlsunset`、`brightnessctl`、`ffmpeg`、`imagemagick`、`yazi`、`tmux`、`babry`、`bennu`、`kurocat-pet-bin`、`fisher` 等。

## 和上游的关系

本仓库不是 GitHub fork，但保留了 Nyxuri v3.1.0 的完整提交历史。需要看上游更新时可以自己加 remote：

```bash
git remote add upstream https://github.com/ech678/Nyxuri.git
git fetch upstream --tags
```

注意上游 `main` 已经是 v4 架构，配置目录结构不同，不要直接合并；要参考旧版就看 `v3.1.0` tag。
