# 结构可视化工作台 · Structure Viewer

仅在本机运行。它的用途是让 Codex **在提出、比较或细化具体结构方案的同时，主动打开自己所讲方案的交互模型**，帮助使用者看懂构件、连接、受力路径或运动。不是要求使用者先写一份建模需求。

![回转升降台示例：左侧选择零件，右侧控制回转、进给、提升与倾斜](docs/preview.png)

## 在 Windows 上开始

1. 准备 **Node.js 22 或更高版本**和支持 WebGL 2 的浏览器。将发布包完整解压到打算长期保留的文件夹。Three.js 已随包提供，无需 `npm install`。
2. 双击 **`Start-Viewer.cmd`**。在打开的示例中，点右侧「平行提升」旁的「播放」，再拖动「底座回转」。只想看模型，到这里即可。
3. **可选：接入 Codex。** 双击 **`Install-Skill.cmd`**，然后开一个新对话。试着说：「请给我一个能平行升降、还能调节俯仰的工作台结构方案，说明连杆怎样连接。」不必另外提出建模要求。

这是本地应用，不是托管在 GitHub 上的在线查看器。**不要直接双击 `public/index.html`**。安装 Skill 不需要把模型上传到 GitHub。

### 内置示例

如果不用双击启动，可在解压目录打开 PowerShell，执行：

```powershell
$sv = (Resolve-Path -LiteralPath '.\tools\sv.mjs').Path
node $sv start
```

打开 [工作台](http://127.0.0.1:4173/) 或在项目下拉菜单中选择“内置示例 · 不保存操作”。示例可以任意操作，刷新即复位；只有主动选择“复制为新项目”才会创建项目。

| 示例 | 可以看什么 | 简图源文件 |
| --- | --- | --- |
| [四轴回转升降台](http://127.0.0.1:4173/?demo=quick-linkage) | 播放“平行提升”，同时拖动底座回转、滑座进给、台面倾斜。切到第二步看两根摆杆。 | [quick-linkage.json](public/examples/quick-linkage.json) |
| [不等长四杆](http://127.0.0.1:4173/?demo=quick-fourbar) | 拖动输入角，同时观察连杆与摇杆的两个活动铰。 | [quick-fourbar.json](public/examples/quick-fourbar.json) |
| [静态双耳支架](http://127.0.0.1:4173/?demo=quick-bracket) | 隐藏销轴，放大查看圆孔、长槽、耳板顶部圆弧和底板圆角。 | [quick-bracket.json](public/examples/quick-bracket.json) |

拖动视图旋转，滚轮缩放，单击选件。运动控制支持拖动、输入数值、同时播放、单独暂停和姿态复位。某个控制所驱动的零件全部隐藏时，控制暂时禁用。纯静态模型不出现运动面板。窄屏下用“零件 / 步骤”和“返回控制”切换面板。

## 跨对话默认流程

`Install-Skill.cmd` 等价于在工作台根目录执行 `node .\scripts\install-skill.mjs`。安装器根据当前位置生成个人级 Skill，写入 `%USERPROFILE%\.agents\skills\structure-viewer`。不要直接复制包含占位符的模板。已有同名目录时安装器会停止，不改动现有 Skill、个人 `AGENTS.md` 或模型项目。移动工作台后，请先将旧 Skill 移出技能目录备份，再从新位置安装。

- 是否触发由 Codex 结合讨论内容判断；若偶尔漏调，可在当前对话输入 `$structure-viewer`。纯理论、规范解释、没有具体几何方案的计算或评审，以及明确只讨论、不建模时跳过。
- 已确定方案就复用已有布置和尺寸，先让关键关系看得懂、关键机构能动。首版默认一份简图、一个自动取景的整体步骤。没有特殊需要，不先写建模程序、手算镜头、逐个采样圆弧、拍多张截图或做拼图。复杂联动可针对端点和中间姿态复核。
- 静态方案直接画零件。运动方案先按讨论确定独立输入及从动关系，再核对发布输出里的控制数量与名称。不要把多个固定姿态当成连续运动。不能表达的约束和假设应直接说明。
- 通过 `preview` 一次完成读取、简图展开、校验、按需启动和发布。Codex 随即打开输出链接，告诉使用者重点看哪里、哪些尺寸或约束是假设，并保留原简图供后续修改。命令里的分段计时不含 AI 构思、编写文件、启动命令进程和浏览器显示时间。

## 新建与续改

在工作台根目录运行第一行得到 CLI 的完整路径，然后可在同一个 PowerShell 窗口切换到其他工作区。下面假定已将简图保存为 `slide-demo.sketch.json`（可使用下方的导向滑台示例）。**仅查看上述内置示例不必执行这些命令。**

```powershell
$sv = (Resolve-Path -LiteralPath '.\tools\sv.mjs').Path
# 新建：输入可以是简图或原 V1。输出链接供 Codex 打开；末尾加 --open 改由系统浏览器打开。
node $sv preview slide-demo '.\slide-demo.sketch.json'
# 续改同一项目时先读摘要，确认项目和版本，再用实际的版本号替换 1。
node $sv brief slide-demo
node $sv preview slide-demo '.\revision.sketch.json' --update 1 --open
```

`preview` 默认只新建，ID 冲突时拒绝覆盖。`--update N` 只更新当前版本恰为 N 的同一项目，版本冲突时先核对，不盲目重试。项目 ID 最多 64 字符，用小写字母和数字，可用单个连字符分段。`brief` 输出版本、零件 ID、运动范围和观察状态摘要；需要完整展开的模型时再用 `context`。简图源文件由调用者保留，项目库保存展开后的 V1。

其他命令（`node $sv <命令>`）：

- `check <文件>`：仅离线校验，不写项目。`start` 启动或复用服务；`status`、`list` 查询服务与项目；`open [id]` 在 Windows 系统浏览器中打开项目。
- `context <id>` 读取完整模型与观察状态。`step <id> <序号>` 从 0 起切换并保存讲解步骤。`screenshot <id>` 查询最近一次在工作台中保存的截图路径。
- `publish <id> <文件>` 为旧兼容命令，同名会新增版本，不用于默认新建流程。`restore <id> <版本>` 将历史模型恢复为新版本。每个项目保留最近 20 个历史模型快照。

默认只监听 `127.0.0.1:4173`，数据目录为 `%LOCALAPPDATA%\CodexStructureViewer`。可用 `STRUCTURE_VIEWER_PORT` 和 `STRUCTURE_VIEWER_DATA_DIR` 指定独立测试服务；命令行和服务应使用相同配置。更新网页后在已打开的标签页中刷新即可；修改服务端代码后需重新启动对应服务。

## 简图 `sketch: 1`

UTF-8 JSON，单位 mm、Z 轴向上，默认转角为度。最小运动示例：

```json
{
  "sketch": 1, "title": "导向滑台", "dof": 1,
  "assumptions": ["全部尺寸及行程为示意值，未校核。"],
  "parts": [
    {"id":"rail", "name":"导轨", "box":[160,12,8], "at":[0,-20,4], "repeat":[2,0,40,0]},
    {"id":"deck", "name":"滑台", "box":[60,60,10], "at":[0,0,13]}
  ],
  "motions": [
    {"id":"feed", "name":"滑台进给", "type":"translate", "axis":"x", "range":[-50,50], "partIds":["deck"]}
  ]
}
```

### 零件和轮廓

- 每件有唯一 `id`，可选 `name`、十六进制 `color`、`opacity`（0.08–1）。`repeat:[数量,dx,dy,dz]` 沿向量重复，数量大于 1 时生成 `rail-1`、`rail-2` 等，可用 `"rail-*"` 引用。展开后总计 1–250 件。
- 每件只选一种：`box:[长,宽,高]`、`sphere:半径`、`cylinder:[半径,长度]`、`cone:[顶半径,底半径,长度]`。`at:[x,y,z]` 为中心，`rot:[rx,ry,rz]` 为 XYZ 欧拉角。圆柱、圆锥默认沿 Z，也可在数组末尾加 `"x"`、`"y"` 或 `"z"` 代替 `rot`。
- `rod:[[x1,y1,z1],[x2,y2,z2],半径]` 用两个端点画任意朝向的圆杆，不再填 `at` 或 `rot`。
- `plate:[平面,起,止,外轮廓,孔轮廓数组]` 沿剩余轴拉伸。平面为 `"xy"`、`"xz"` 或 `"yz"`，轮廓坐标按两个轴的顺序填写；可省略孔数组，`at` 为额外偏移，不填 `rot`。
- 轮廓可用 `["circle",x,y,r]`、`["slot",x1,y1,x2,y2,r]`（两端圆心）、`["round",左,下,右,上,r]`，或二维点数组。点数组中可插入 `["arc",cx,cy,r,起角,止角]`，从平面第一轴正方向起算，按给出的角度增减方向走弧。轮廓自动闭合。

### 运动与讲解

- `motions` 每项对应一个独立输入，`id` 唯一，`range:[最小值,最大值]` 为非零行程。`dof` 核对预期输入数与实际控制数量，**不是**从几何自动推算机构的物理自由度。静态方案可省略这两个字段。
- 默认 `rotate`，使用 `pivot:[x,y,z]`、`axis` 和 `partIds`；沿轴平移用 `type:"translate"`。`axis` 为 `"x"`、`"-y"` 等或三维非零向量。所有坐标按同一基准姿态给出。`rest` 是所画姿态的输入读数，`initial` 是首次打开时的默认读数；两者默认 0，实际输入限制在行程内。
- 按上游到下游顺序排列。子运动 `parent:"上游运动id"` 将下游零件纳入上游；同一零件被不同输入驱动时，按数组顺序叠加变换。`followers` 让同一输入驱动多组构件，可分别指定轴、轴心和 `scale`，每组变化量为 `(输入读数 - rest) × 该组倍率`。`type:"orbit"` 配合 `point` 让构件跟随销轴作圆周平移而不自转。同一输入的不同组不得重复分配零件。
- 平面四杆按基准图给出 A、B、C、D 四个平行铰轴上的点。A 是主动杆的 `pivot`，`partIds` 指定主动杆 AB；`fourBar` 中 `inputPin` 为 B，`outputPin` 为 C，`outputPivot` 为 D，`couplerIds` 是连杆 BC，`rockerIds` 是摇杆 DC。只给主动输入一个控制，平台按基准图的装配分支计算其余两杆，拒绝退化基准姿态和行程内无法闭合或经过闭合奇异点的输入。铰点位置和零件孔位仍需建模时正确对应。
- 可选 `steps`：每步有 `title`，可加 `text`、`hide`、`highlight`、`transparent` 和 `motionValues`（如 `{"feed":20}`）。`fit` 可指定观察方向 `direction`、局部零件 `partIds`、留边倍率 `padding` 和最多 12 个取景样本 `poses`（如 `[{"feed":-50},{"feed":50}]`）。取景包含当前姿态和这些样本，不会改变实际姿态。省略步骤自动生成整体视图。

## 显示、兼容性和边界

- `check`、`preview`、`publish` 继续接受完整的 `schemaVersion: 1` JSON，参见 [folding-bracket.json](examples/folding-bracket.json)。旧的 `step.motion` 仍可使用，不与 `motionValues` 混写。升级不重写旧模型，也不会凭几何外形给旧项目补出未定义的运动。
- 圆柱、圆锥和简图圆形轮廓按半径分段，整圆 48–112 段，局部圆弧按角度分配。拉伸侧面的浅折角默认平滑，端面和锐边保持分离；刻意保留细分棱面时简图板件设 `smooth:false`，完整 V1 用 `geometry.smooth:false`。旧版显式折线不会被猜测成精确圆弧。相同几何复用网格缓冲；画面静止后停止连续绘制。
- 仅用于表达结构概念。尺寸、边界和构造细节应区分给定值与假设。运动演示不是通用 CAD 约束、接触、干涉或动力学求解，不验证承载力、稳定性、连接设计、制造性或施工性。
- 在安装目录运行 `node --test`，服务测试使用临时目录和独立端口，不向日常项目库写入示例或测试数据。

## 数据与第三方组件

- 仓库包含程序、内置示例、Skill 模板与测试，不包含个人模型库。项目版本、观察状态、项目截图和服务日志默认留在工作台目录之外。迁移时如需保留个人数据，请单独备份 `%LOCALAPPDATA%\CodexStructureViewer` 以及自己保存的简图源文件；只复制程序不能恢复这些数据。
- 自带 Three.js 和 OrbitControls，见 [版本说明](public/vendor/three/VERSION.txt) 和 [第三方 MIT 许可证](public/vendor/three/LICENSE)。该许可证对应这些第三方文件。
