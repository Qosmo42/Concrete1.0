---
name: structure-viewer
description: 当 Codex 提出、比较或细化具体结构或机械方案，且构件布置、连接、空间形态、受力路径或机构运动可以通过三维帮助理解时，主动生成、校验并打开本地交互示意模型，不等用户另提建模要求。纯理论、规范解释、没有具体几何方案的计算或评审、用户要求只讨论或不建模时跳过。
---

# Structure Viewer

模型是对你正在讲的方案的解释，**不是让用户先提建模需求**。复用已经确定的方案和尺寸，不因小细节缺失重做方案。静态结构只做静态模型。标清哪些尺寸、行程和约束是假设，模型不是结构分析、干涉检查或工程校核。

## 先给可操作的首版

- 先抓住用户要看懂的构件、接口和运动。直接写下方简图 JSON，默认一个整体视图；必要时加局部步骤。次要紧固件、外观细节、报告、截图和拼图不作为首版前置任务。不要默认遍读源码、验证器、旧示例或手写建网、取景、截图脚本。
- **运动方案**先按讨论内容列清每个独立输入（包括轴向自转；左右独立就分开），将预期数写进 `dof`，逐一对应 `motions`，按讲解重点命名。先保证核心机构能动。联动件随同一输入，不冒充独立轴；不要用复制多套静态姿态和显隐代替连续运动。若无法表达某约束，明确指出简化和遗漏，别把示意说成求解。
- 在当前任务工作区用描述性新文件名保存，避免覆盖别的源文件。用新项目 ID（小写字母、数字、连字符），一次命令完成读取、展开、校验、按需启动与发布。无需先 start/list/check/publish。核对返回的零件数和控制名称，纠正缺失项。若 ID 冲突则换 ID。

```powershell
$sv = '{{VIEWER_CLI}}'
node $sv preview slide-demo '.\slide-demo.sketch.json'
```

成功后立即用 `open_in_codex` 的浏览器面板打开命令输出的本地链接；没有面板时在 preview 命令末加 `--open`，或执行 `node $sv open slide-demo`。不默认再做多轮浏览器检查和美化；不确定的复杂联动可针对端点和中间态复核。答复里给可点击模型、最值得操作的位置、必要假设和源文件。故障时先说明方案和未展示的部分，不上传到外部服务。

续改已有项目才用 `node $sv brief slide-demo` 读版本和状态，优先改原简图的副本；确需完整模型再 `node $sv context slide-demo`。仅在确认续改同一项目时用 `node $sv preview slide-demo '.\revision.json' --update 1`（1 换成读取的版本）。冲突先重读核对，不自动覆盖。

## 简图速查

```json
{"sketch":1,"title":"导向滑台","dof":1,"assumptions":["全部尺寸、行程为示意值，未校核。"],
 "parts":[{"id":"rail","name":"导轨","box":[160,12,8],"at":[0,-20,4],"repeat":[2,0,40,0]},
          {"id":"deck","name":"滑台","box":[60,60,10],"at":[0,0,13]}],
 "motions":[{"id":"feed","name":"滑台进给","type":"translate","axis":"x","range":[-50,50],"partIds":["deck"]}]}
```

- mm，Z 朝上，角度 °。`at` 中心，`rot` 为 XYZ 欧拉角；可选 `color` 十六进制、`opacity`。每件选一种：`box:[长,宽,高]`、`cylinder:[半径,长,"y"]`（默认 z）、`cone:[顶半径,底半径,长]`、`sphere:半径`、`rod:[[x,y,z],[x,y,z],半径]`（两端点，不用 at/rot）。重复 `repeat:[数量,dx,dy,dz]` 产生 `rail-1` 等，可用 `"rail-*"` 引用。
- 板件 `plate:["xy",起,止,外轮廓,孔轮廓数组]` 沿剩余轴拉伸，也可 `xz/yz`。内外轮廓可用 `['circle',x,y,r]`、`['slot',x1,y1,x2,y2,r]`、`['round',左,下,右,上,r]` 或二维点数组夹 `['arc',cx,cy,r,起角,止角]`。JSON 实际用双引号。不要手列圆弧点。
- 转动省略 `type`，填 `axis`（如 `"-y"` 或方向向量）、`pivot:[x,y,z]`、`range`、`partIds`；`rest` 是所画姿态的读数，`initial` 是打开时的读数。按上游到下游排列，子运动 `parent:"前一运动id"` 让整个下游随上游运动。不同运动重叠目标按顺序叠加，坐标均用基准姿态。`followers` 可配其他轴心、倍率 `scale` 或 `type:"orbit"` 加 `point` 做平行连杆随销平移。
- 非等长平面四杆：用主动杆 `pivot` 和 `partIds`，另加 `"fourBar":{"inputPin":[24,32,0],"outputPin":[88,60,0],"outputPivot":[100,0,0],"couplerIds":["link"],"rockerIds":["rocker"]}`。按基准图给出两活动铰、另一固定铰；连杆和摇杆由平台闭合，不必逐帧计算。不能跨死点。示例路径相对于工作台根目录（`$sv` 所在 `tools` 文件夹的上一级）。见 `public/examples/quick-fourbar.json`。
- 讲解可用 `steps:[{"title":"局部","text":"说明","motionValues":{"feed":20},"fit":{"partIds":["deck"],"direction":[1,-2,1],"poses":[{"feed":50}]}}]`。不写镜头则自动适配。按需参考工作台根目录下的 `public/examples/quick-bracket.json`（孔、槽、圆角）、`public/examples/quick-linkage.json`（四轴联动），或同一安装目录的 `README.md`。原 V1 JSON 仍可直接发布。
