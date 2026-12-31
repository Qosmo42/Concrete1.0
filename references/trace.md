# 按疑点追踪路径和交线

先读[取证的命令约定](evidence.md)，查清对象名、视角与细分。两种模式分别运行。先看无标记灰模，再看标记。每次复拍更换输出目录。

<a id="flow"></a>
## 控制边投影

灰模看不清主流，且已有可信的控制边编号时使用。沿基础网格选少量从起点到末端的连续纵边。新建时可复用构造器保存的排号。每条路径至少两个不重复的相邻顶点，拓扑改变后重查编号。若主流横跨多列或靠峰线迁移表达，可改用引导线、分段截面或峰位轨迹。

下列 `paths.json` 对应[构造示例](surface.md)的两条外缘。每条路径的 `label` 唯一。替换实际集合名、网格名和编号，使用默认灰模样式。

```json
[
  {"label":"左缘","object":"Flow","indices":[0,9,18,28]},
  {"label":"右缘","object":"Flow","indices":[8,17,27,37]}
]
```

```powershell
Invoke-BlenderHairCheck render_views.py --collection "Hair" --flow paths.json --out traced --views back rear
```

```bash
run_blender_hair_check render_views.py --collection "Hair" --flow paths.json --out traced --views back rear
```

逐张对看普通灰模与 `*_flow.png`。圆点表示起点，颜色与世界坐标见 `manifest.json` 的 `control_paths`。彩线按基础控制网格投影，包含被挡住的部分。底图使用所选细分和视口修改器。两者的偏移可能来自细分、形态键或绑定，不能据此判断悬空或穿模。确认实际变形时用求值后的截面和无标记灰模。没有可信编号则跳过本工具。


<a id="study"></a>
## 同机位拆解与交线

当隐藏路径、回绕或换层影响造型，或需要区分路径中断、曲面穿插与外围遮挡时使用。先查 inventory。只选参与同一局部关系的网格，集合保留需要一起看遮挡的外围。先用 `--views` 指定能看清的角度，避免批量渲染无关对象。

```powershell
Invoke-BlenderHairCheck render_views.py --collection "Hair" --out detail --study "Inner" --study "Outer" --views front 45:5 right
Invoke-BlenderHairCheck render_views.py --collection "Hair" --out retake --study "Inner" --study "Outer" --views front 45:5 right --frame-from detail/manifest.json
```

```bash
run_blender_hair_check render_views.py --collection "Hair" --out detail --study "Inner" --study "Outer" --views front 45:5 right
run_blender_hair_check render_views.py --collection "Hair" --out retake --study "Inner" --study "Outer" --views front 45:5 right --frame-from detail/manifest.json
```

- 每个 `--study` 传一个精确网格名。对象个数和路径条数可以不同。单物体可测非相邻面自交。同物体多岛或同片多段若需分色，先在临时副本上按岛或面组隔离，保留原件核对变形与接缝。省略 `--style`、`--only` 和 `--hide`。首次画幅围绕所选组，覆盖范围不足时扩展 `--scale`，复拍保持顺序和机位。
- 打开 `study.html` 或直接查看各角度的 PNG。`solo_序号` 顺序同参数，`group` 为分色组合，`gray` 为组合灰模，`lines` 在灰模上标出交线，`context` 把选中组放回集合。核对 [逐束检查](structure.md) 的三种状态。分色与交线仅在诊断副本生成。
- [study_layers.py](../scripts/study_layers.py) 由渲染脚本加载。对相同求值网格的三角面做空间相交测试。`study.json` 中 `pairs` 按物体对列出交线，两个名字相同表示物体内部。`segments` 含当前快照面号 `faces`、世界坐标端点和类型。红色 `cross` 穿过两个三角形内部，橙色 `edge` 沿一侧或两侧三角边，可能是贴边，也可能沿网格边穿过。移动截面复核。叠图透视显示被遮挡线段，范围仅限所选网格，外围需单独选入才参与检测。
- `cross_length` 仅为红色线段长度之和，单位是世界坐标单位。只在相同尺度、选择范围和细分下辅助定位，不能据此判定穿入深度、可见程度或造型优劣。自交排除共享顶点的三角面。共面、点接触、退化、极短或近乎平行的交线可能无法解析，`skipped_candidates` 仅列已进入计算但未产生线段的候选。空结果仍要看近处折返、共面闪烁、可见接缝和相邻截面。
