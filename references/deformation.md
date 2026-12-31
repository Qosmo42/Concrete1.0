# D · 在宽面内塑形

输入 C 的开放网格和需保留的边缘、接触点。找到一个纵边沿流向、横排跨发束的连续四边面区。标出局部影响范围、隆起中心经过的顶点列以及何处淡出。同层束先沿同一片面塑形，在侧背灰模和反光下验证，再决定[分叉或独立层](layers.md)。已有可靠换层证据时保留独立路径。

| 操作 | 控制点怎么动 | 复查或回退 |
|---|---|---|
| 局部隆起 | 在指定排段沿局部法线抬起少数内部列，向左右与上下游平滑衰减 | 斜角能辨认一束，外缘未被推圆 |
| 非对称截面 | 两侧使用不同衰减距离，让峰值偏向受力侧，另一侧缓慢过渡 | 避免截面两边翻向背面 |
| 峰线迁移 | 让受力中心随弧长平移，跨列时让邻列逐步接力 | 沿发流查看峰线，采样不足的台阶优先调整列距 |
| 局部凹陷 | 在相邻峰之间用负偏移画短浅槽，错开起止 | 黑线贯通时缩短、减浅或交给贴图 |
| 区域扭转 | 围绕局部切线仅旋转选定横向区间，外侧逐渐恢复 | 反光带应连续，单片翻折时减角度、展宽过渡 |
| 边缘释放 | 把一侧边缘沿法线抬起并可横移，保留另一侧搭接 | 需要两侧独立转向时可拆边。正面仍可重叠，斜看确认层距 |

先在一段上验证一个改动。保留有依据的平顺面，避免把所有区域都刻出沟槽。交替起伏只能在有分流依据处使用。过渡不连续时撤回，检查法向、列序、窗口和支撑。

## 可选 Blender Python

[deform_surface.py](../scripts/deform_surface.py) 接收按根到梢排列的矩形点阵。行内列序固定，坐标为同一局部空间。下面的片段在已有 `rows`、已解析的 Skill 根目录 `skill_dir` 与局部隆起高度 `h` 上运行。先在副本计算。各项均相对同一基准叠加，重复试验从原始点阵开始，避免累计漂移。

```python
# SPDX-License-Identifier: GPL-3.0-or-later
import runpy
from pathlib import Path
d = runpy.run_path(str(Path(skill_dir) / 'scripts' / 'deform_surface.py'))
ops = [
    dict(window=(0,.23,.56,.92), peak=(.31,.55), radii=(.23,.35), height=h),
    dict(window=(.18,.36,.54,.75), peak=(.56,.69), radii=(.12,.18), height=-.24*h),
    dict(window=(.33,.51,.71,1), edge='right', radii=(.32,.1), height=.35*h, slide=.2*h),
    dict(window=(.25,.48,.58,.89), peak=(.37,.46), radii=(.26,.28), twist=6),
]
sculpted = d['deform'](rows, ops, pins=[(0,0)])
```

- `window` 依中心路径累计弧长表示起效、全效开始、全效结束、淡出。每行按横向弧长归一。位置参数为 0 到 1 的比例。默认端排锁定。横截面绕行较大时可传 `normal_mode="surface"` 沿各点局部法线起伏，默认 `"row"` 共用每排的弦与流向确定的法线。扭转轴始终跟随该排的中心路径。
- `peak` 为峰位置的起止值，`radii` 为左右影响宽度。`height` 与 `slide` 使用局部长度，正法线由发流切向叉乘横向确定。`twist` 为度数。内部操作默认锁两侧，`edge` 指向被释放的 left 或 right，与 peak 互斥。需要锁另一侧时保证衰减在到达它之前归零或明确加 pins。pins 是局部行列索引。
- 新建时把结果逐排交给 [Sheet](surface.md)。已有网格按面连接记录二维顶点编号 `ids`，先用 `d['mesh_rows'](obj, ids)` 取值。仅在获准编辑的本地单用户工作副本上可用 `d['apply_patch'](obj, ids, ops, pins=...)` 原位写回。计算和检查在写入前完成。形态键、链接或共享数据须另行处理。审查模式只取值不写回。
- 开口前最后一排仍需保留峰线时，对上游点阵使用 `deform(rows, ops, domain=(0, s))`。s 是共享段在完整发流上的弧长占比，取自项目路径。窗口与峰线仍按完整发流参数计算，s 处在影响范围内时末排不再锁定。取变形后的最后一排作为共边再 `fork`，各支前几排承接它的形状、切线和弓高。已经分叉的网格要核对共享点及两侧邻面，检查范围外的面不会被脚本自动保护。若必须锁接缝，保留默认 domain 或显式 pins。两种模式均适用于 apply_patch。
- 分叉上游和各支分开处理，锁住接缝。矩形区不可跨洞或跨支。默认检查退化、相对基准翻转或法线转过直角的三角形，触发时先减幅并查方向。该检查无法排除自交或穿插。窄幅特征可能未采样到，检查实际点位与亮带，按需增加受影响列。

## 可运行的跨分叉衔接示例

仅在开口排峰线被压平、亮带被截断时加载。传入已解析的 `skill_dir`，在空白工作场景执行。保留变形后最后两排，先将同一支的各列沿上游切线延续，再平滑释放横向位置和弓高。下面用两支演示，开口、峰位和长度都按新项目重定。

```python
# SPDX-License-Identifier: GPL-3.0-or-later
import bpy, runpy
from pathlib import Path
from mathutils import Vector

lib = Path(skill_dir) / 'scripts'
Sheet = runpy.run_path(str(lib / 'surface.py'))['Sheet']
deform = runpy.run_path(str(lib / 'deform_surface.py'))['deform']
base = [[(j/8-1, 0, 1.8-i*.15) for j in range(17)] for i in range(13)]
features = [
    dict(peak=(.41,.28), radii=(.24,.28), height=.18, window=(0,.4,.7,1)),
    dict(peak=(.59,.76), radii=(.25,.21), height=.10, window=(.1,.5,.7,1)),
]
rows = deform(base, features, domain=(0,.60))
grid = Sheet(rows[0])
edge = grid.root
for r in rows[1:]:
    edge = grid.advance(edge, r)
left, right = grid.fork(edge, 8)
for branch, first, count, side in [(left,0,9,-1), (right,8,7,1)]:
    rim = rows[-1][first:first+len(branch)]
    prev = rows[-2][first:first+len(branch)]
    center = rim[len(rim)//2]
    for k in range(1, count+1):
        t = k/count
        width = 1-.986*t*t
        drift = Vector((side*.16*t*t, .06*t*t, 0))
        next_row = []
        for p,q in zip(rim,prev):
            delta = p-q
            anchor = center + delta*k
            next_row.append(anchor + (p-center)*width + drift)
        branch = grid.advance(branch, next_row)
demo = grid.build('Fork transition', bpy.context.collection, levels=2)
```

示例的开口排处于两条峰线的全效区间。若已有网格的上一排与开口排转角较大，先平顺转向并缩短切线外推范围，再用目标轨迹接管，避免把相邻列外推到互相穿过。用[双峰开关与截面](../assets/ridges.png)和[斜向宽尾多角度](../assets/sweep.png)理解实际应用。这两张来自另一件独立试作，示范同一原则，形状与代码里的简化网格不同。
