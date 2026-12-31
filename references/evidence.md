# 取证与复拍

<a id="cli"></a>
## 自动选择执行环境

从当前 Skill 所在目录解析脚本绝对路径。用本机 Blender 的独立后台进程处理已保存的 .blend，禁用自动执行。脚本使用 Blender 自带的 Python 环境，控制边投影和拆解还会导入 NumPy。把产物写入项目的独立工作目录，避免写进 Skill 安装目录。已有交互场景含未保存改动时，先确认审查的是哪个版本。仅查看交互场景可用 Blender 工具取视口图，不覆盖打开的工程。

1. 读取执行端系统和当前 Shell。Windows 选 `powershell` 块。Unix 用 `uname -s` 区分 Darwin（macOS，优先 zsh）和 Linux（优先 Bash）。两者都选 `bash` 块，当前是 sh 或 fish 时显式启动 Bash 或 zsh。远程、容器和 WSL 使用运行 Blender 那一端的路径。若 WSL 需调用 Windows 版 Blender，切换到 Windows PowerShell 并传 Windows 路径。
2. 优先采用用户指定的 Blender 可执行文件，用 `BLENDER_BIN` 传绝对路径。否则查 PATH 和常见安装位置。未命中时检查实际安装或解压目录，设置该变量后重试。用 `--version` 核实程序。无法运行时，改用等价的视口操作或已有证据并说明限制。
3. 在本轮新建的工作目录中运行命令。把 `tools`、`model` 换成实际绝对路径。将所选平台的初始化块和本次需要的同语言示例一起交给独立的 Shell 进程。输入 JSON 和相对输出路径均以工作目录为准。下方函数在 Blender 返回非零退出码时立即终止本批命令。核对退出码和实际产物，失败后定位首条失败命令，修复后用新输出路径重试。无依赖的任务可另起一批继续。

### Windows · PowerShell

```powershell
$ErrorActionPreference = 'Stop'
$env:PYTHONUTF8 = '1'
$env:PYTHONIOENCODING = 'utf-8'
$blender = $env:BLENDER_BIN
if (-not $blender) {
    $blender = (Get-Command blender.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
}
& $blender --version
if ($LASTEXITCODE -ne 0) { throw 'Blender --version failed' }
$tools = 'D:/skills/tressform/scripts'
$model = 'D:/project/model.blend'
$common = @('--background','--factory-startup','--disable-autoexec',$model,'--python-exit-code','1','--python')
function Invoke-BlenderHairCheck {
    param([string]$ScriptName)
    & $blender @common "$tools/$ScriptName" -- @args
    if ($LASTEXITCODE -ne 0) { throw "$ScriptName failed (exit $LASTEXITCODE)" }
}
```

### macOS · zsh 与 Linux · Bash

```bash
export PYTHONUTF8=1 PYTHONIOENCODING=utf-8
blender="${BLENDER_BIN:-$(command -v blender || true)}"
if [[ -z "$blender" ]]; then
  case "$(uname -s)" in
    Darwin) candidates=(/Applications/Blender.app/Contents/MacOS/Blender
                        "$HOME/Applications/Blender.app/Contents/MacOS/Blender") ;;
    Linux)  candidates=("$HOME/.local/bin/blender" /opt/blender/blender) ;;
    *)      candidates=() ;;
  esac
  for candidate in "${candidates[@]}"; do
    if [[ -x "$candidate" ]]; then
      blender="$candidate"
      break
    fi
  done
fi
[[ -x "$blender" ]] || { echo 'Set BLENDER_BIN to the Blender executable' >&2; exit 1; }
"$blender" --version || exit 1
tools="/path/to/tressform/scripts"
model="/path/to/model.blend"
common=(--background --factory-startup --disable-autoexec "$model"
        --python-exit-code 1 --python)
run_blender_hair_check() {
  local script_name="$1"
  shift
  "$blender" "${common[@]}" "$tools/$script_name" -- "$@" || exit "$?"
}
```

若工具直接接收参数数组，按上面的顺序逐项传入可执行文件、公共参数、脚本绝对路径、`--` 和脚本参数。保留每个路径或对象名为单独一项。每次确认退出码为零后再启动依赖它的命令。

## 读取对象清单

```powershell
Invoke-BlenderHairCheck inspect_hair.py --inventory --report inventory.json
```

```bash
run_blender_hair_check inspect_hair.py --inventory --report inventory.json
```

对象名含中文或特殊符号时保留原始字符，优先从 UTF-8 报告取值。若内置 Python 的终端仍报编码错误，临时脚本用 `json.dumps(data, ensure_ascii=True)` 输出，并以 UTF-8 读写文件。

读取 [inspect_hair.py](../scripts/inspect_hair.py) 的 JSON。用 `collections`、`objects` 和 `in_layer` 核对精确集合名、所属集合、隐藏对象与代理。确认集合只含目标发片及其子集合。若混有辅助物或只存在于场景根集合，在后台临时集合内链接目标再检查。没有文件时省略文件检查，不编造读数。

## 先看灰模，再按疑点选证据

```powershell
Invoke-BlenderHairCheck render_views.py --collection "Hair" --out base
Invoke-BlenderHairCheck render_views.py --collection "Hair" --out primary --frame-from base/manifest.json --only "Main" --only "Sides"
Invoke-BlenderHairCheck render_views.py --collection "Hair" --out hide_one --frame-from base/manifest.json --hide "Overlay"
Invoke-BlenderHairCheck render_views.py --collection "Hair" --out fit --frame-from base/manifest.json --guide "Head"
Invoke-BlenderHairCheck render_views.py --collection "Hair" --out gloss --frame-from base/manifest.json --style gloss --views rear 145:8 165:8
```

```bash
run_blender_hair_check render_views.py --collection "Hair" --out base
run_blender_hair_check render_views.py --collection "Hair" --out primary --frame-from base/manifest.json --only "Main" --only "Sides"
run_blender_hair_check render_views.py --collection "Hair" --out hide_one --frame-from base/manifest.json --hide "Overlay"
run_blender_hair_check render_views.py --collection "Hair" --out fit --frame-from base/manifest.json --guide "Head"
run_blender_hair_check render_views.py --collection "Hair" --out gloss --frame-from base/manifest.json --style gloss --views rear 145:8 165:8
```

[render_views.py](../scripts/render_views.py) 快照当前帧的视口求值网格，在独立场景输出 Workbench PNG 和 `manifest.json`。每次指定新目录。只取当前视图层内可见的网格，显式 `--include-hidden` 可加入隐藏对象。核对清单的 `objects`、`omitted`、`guide` 和帧号，排除替代版本、展示遮片和隐藏测试体。头模只在指定后加入试戴组。单物体内的多个网格岛用临时副本按连通性或面组选取。

- 取证前选择与疑点相关的模式，见下表。相同阶段对照重用相机与角度。
- 全面检查默认正、左右、背、斜前、斜后和顶视。局部问题用 `--views front oblique right` 等组合。默认观察者在世界 −Y，向上为 +Z。若朝向不同，首轮用 `--front X Y Z --up X Y Z`，方向从模型指向观察者。left/right 表示相机在正视图的左/右侧。自定义角度写成 `偏航:俯仰`，向观察者右侧偏为正，可用 330 表示 −30。
- `--style silhouette` 看剪影，`clay` 看形体，`gloss` 看亮带。局部放大先设 `--center X Y Z --scale 宽度 --size 像素`。以第一次清单配合 `--frame-from` 复拍时，省略 `--size`、`--center`、`--scale`、`--front` 和 `--up`，脚本会从清单读取这些设置。同一组对照使用相同视角参数和样式。出现裁切要以足够大的共同画幅重拍两版。
- 正交检查图独立于项目相机。透视参考或最终材质须另用匹配机位和项目渲染器复核。检查图无法证明文件的默认显示、贴图、动画或最终渲染效果。几何节点未实现的实例、依赖脚本驱动的形态和渲染专用修改器另查。
- 打开实际图片。基础阶段看主体。组合后及终稿先看无标记全层灰模，再与主体对照、逐层开关核对轮廓与留白，恢复全层复查并按需对照试戴。不能展示 SVG 时用本机浏览器栅格化预览或在 Blender 截取同一平面。不要仅凭路径和数值推断画面。

## 什么时候运行几何检查

全模审查、交付前，或局部怀疑自交、厚度、分叉、UV、贴合时执行相关项。JSON 也以 `HAIR_REPORT ` 前缀输出。报告及 SVG 仅新建。

集合检查与完整灰模默认只取当前视图层的可见网格。对照报告和渲染清单中的 `objects`、`omitted`、`guide`，先确认疑点对象都在检查范围内。仅在确需检查隐藏网格时给两条命令都加 `--include-hidden`。它不会加入已从当前视图层排除的集合。只需隐藏的试戴头模时，单独指定 `--guide "Head"` 即可。清点对象仍用 `--inventory`，不受可见性筛选影响。

```powershell
Invoke-BlenderHairCheck inspect_hair.py --collection "Hair" --pairs --modes cage viewport render-levels --report geom.json
Invoke-BlenderHairCheck inspect_hair.py --collection "Hair" --guide "Head" --sections-svg cuts.svg --normal 0 0 1 --fractions 0.4 0.55 0.7 --report fit.json
```

```bash
run_blender_hair_check inspect_hair.py --collection "Hair" --pairs --modes cage viewport render-levels --report geom.json
run_blender_hair_check inspect_hair.py --collection "Hair" --guide "Head" --sections-svg cuts.svg --normal 0 0 1 --fractions 0.4 0.55 0.7 --report fit.json
```

- 要审查颜色或可绘制 UV 时，在集合检查命令加 `--materials`。它附带材质节点、有效连线、图像来源和 UV 问题面区间。按[材质与交付](delivery.md)核对实际使用的通道。
- `topology` 对应基础网格。先找退化面、孤立点、绕序异常、多面共边、封闭壳及加厚修改器。边界和多岛可能来自分叉与合并。
- `checks` 中的 `cage`、`viewport`、`render-levels` 分别为原网格、视口求值、将视口可见细分暂调到渲染级别的近似。高细分可先限于前两种。不同阶段面号不通用。
- `self_candidates` 排除共享顶点的面。跨物体看 `--pairs` 的 `between_candidates`，试戴看 `--guide` 的 `guide_candidates`。null 是未测，空数组是本轮未检出。用样例中的世界面心找附近面，面心不等于交点。通过灰模判断根部藏入、正常搭接或可见穿插。相邻面折回、共面闪烁和有间隙的悬空仍须目检。
- 已知支撑对象时可追加 `--distance "Overlay" "Main"`，不同发片对可重复传入。两端须是集合内网格或已指定的试戴物。`checks[].spacing` 给出第一物体各有面顶点到第二物体表面的最近距离采样、最小/中间/最大样本位置。单位为世界坐标单位。它是单向无符号采样，受网格密度和自由段长度影响，不等同于两表面精确距离、穿透深度或沿法线的间距。按给出的坐标找到支撑附近，看相邻截面再下结论。
- 对层间问题，按[搭接与分叉](layers.md)追踪同一对边缘。法向取世界空间局部发流切向。分数按发片沿法线投影的最小到最大位置计算，和发长无直接对应。看 `checks[].sections.cuts` 的 `plane_offset`，复查用 `--offsets` 加这些世界坐标值替代 `--fractions`，保持坐标系、姿势和法向一致。默认切 viewport，可用 `--section-mode` 选择已检查的阶段。
- SVG 同图共用比例，灰线为支撑物，按对象分色，分叉或折回可能同色多段。切面共面时略微移动复核，线粗与段数不能当作厚度或通过阈值。

## 六种取证方式

| 要回答的问题 | 操作 | 记录 |
|---|---|---|
| 最宽点和留白是否改变 | `--style silhouette` | 外缘、开口方向及遮片状态 |
| 发量与剪影是否一致 | `--style clay`，分开拍有无头模 | 头部侧后跨度、接触和离面 |
| 局部曲率是否突然改变 | `--style gloss` 配合相邻视角 | 亮带收窄位置与对象 |
| 谁在前，交叉是否换序 | `--style parts` 与输出的 legend.html | 颜色对应的网格名，按对象名固定，无关图层开关不改变配色。相近色或同物体内多岛再隔离确认 |
| 疑似悬空从哪里开始 | `inspect_hair.py --sections-svg` 配合局部法向 | 多个相邻切面和同一对边缘 |
| 装饰层是否替代主体 | 反复使用 `--only` 选主面或 `--hide` 移除候选层 | 关闭后丢失的作用，以及该层是否实际属于主体 |

渲染可指定 `--levels viewport`（默认）、`render`（匹配视口可见细分的渲染等级）或 `cage`（仅关闭细分，仍保留其他视口修改器）。这与检查脚本的原始 cage 不完全等价。复拍时显式匹配 levels，frame-from 仅复用取景。若目标是对照两份模型，统一视角、显示方式和有效细分，标明按头模尺寸、发型高度还是实际单位比较。

渲染清单的 `bounds`、`object_bounds` 给出发片顶点相对取景中心沿基准右、前、上三轴的范围。截面报告的 `hair_bounds` 与 `object_bounds` 是同一切面内 U、V 的世界投影范围，空截面为 null。前者排除支撑物，后者按物体记录。用相减所得跨度复核主体和外层。孤立发丝、姿态和不同取样平面都可能改变跨度。先看图确认再判断。

要核对组合前后的主流、定位遮挡物或成组隐藏时，按[视觉复查](visual-review.md)使用 `--review`。当方向不明或疑似层间穿插时，按需选择[控制边投影](trace.md#flow)或[同机位拆解与交线](trace.md#study)。
