# 重复与设计节奏

只在发现同步、等距或镜像疑点时加载。先根据支撑、方向和功能对相邻发束分组。只比较同一阶段、相同尺度和相近用途的区域。先看[分色和主体图](evidence.md)定位，再决定是否测量。

## 两种检查

用 [inspect_repetition.py](../scripts/inspect_repetition.py)，命令变量见[取证](evidence.md)。两种输入可单独使用。

```powershell
Invoke-BlenderHairCheck inspect_repetition.py --object "Flow" --axis 0 0 -1 --across 1 0 0 --band 0.5 1 --report edges.json
Invoke-BlenderHairCheck inspect_repetition.py --tracks tracks.json --mirror 1 0 0 --origin 0 0 0 --report profiles.json
```

```bash
run_blender_hair_check inspect_repetition.py --object "Flow" --axis 0 0 -1 --across 1 0 0 --band 0.5 1 --report edges.json
run_blender_hair_check inspect_repetition.py --tracks tracks.json --mirror 1 0 0 --origin 0 0 0 --report profiles.json
```

**边界模式。** 重复 `--object` 分对象输出。默认视口求值，`--mode cage` 查基础网格。axis 指向局部发梢，across 指向横向，均为世界坐标。band 在每个对象的边界投影最小和最大位置间取区间，默认全段。报告将开放边界沿轴的局部极大、极小点记作 `tips`、`notches` 候选，给出坐标、纵向跨度和横向投影间距。相邻等高点按一段计，flat_runs 对应组成这段的顶点，代表点靠近段中心。浮点噪声导致同一平顶出现多个峰时，可用 `--flat-epsilon` 指定与数据精度相符的世界单位容差，默认仅合并完全等高的相邻点。边界多分支或缓坡连续落入容差但累计跨度过大时会标为 unclassified，需手查。回弯和多个网格岛可能误检。回看轮廓并核对坐标，避免直接把极值数量解释为发梢数。弯曲发束改轴或改用逐排检查。

**逐排模式。** 用生成时保留的控制排编号或按边流重建。`tracks.json` 记录一组发束，每个 label 唯一，object 是精确网格名，rows 从根到梢且每排等长。可选 support 为另一张支撑网格的名称。[控制边投影](trace.md#flow)使用的 `paths.json` 只记录单条边链的编号，不能直接代入。以下索引对应[构造示例](surface.md)中的两条分支，分别沿公共排的不同列起步。运行时替换为实际编号。

```json
[
  {"label":"a","object":"Flow","rows":[[9,10,11,12],[18,19,20,21],[28,29,30,31]]},
  {"label":"b","object":"Flow","rows":[[12,13,14,15,16,17],[22,23,24,25,26,27],[32,33,34,35,36,37]]}
]
```

只用基础控制网格。每个矩形区不跨洞，两个区域可共用边界点。查看沿弧长的横排弦宽、最大离弦距离、中心线转角与可选支撑距离。短路径用于接口验证，曲率趋势需要足够多排。对照以下字段和画面。

| 现象 | 读数与限制 | 无设计依据时的动作 |
|---|---|---|
| 发根等距、两侧完全镜像 | roots 中的横向间距。mirror 指定镜面法向，origin 指定面上一点，仅比较根梢反射距离 | 从分缝、着力点和遮挡顺序重定分区 |
| 开口集中、针齿齐排 | notches.along.span 及投影视图。应先剔除非开口极值 | 查峰线、分支搭接和首次见缝的位置。无需用同一排控制三者 |
| 同步变宽、鼓起和收尖 | width_peaks、bow_peaks 与 width_rms、bow_rms、tail_width_rms。弓高不含正负方向 | 分别调两侧边、峰位和收束区 |
| 同排转折、层间等距 | turn_peaks、turn_deg_rms、min_vertex_gaps。转角受排距影响，最小距离会跳到另一支撑部位 | 看分色与相邻截面，按支撑分配转折和释放 |

各曲线按归一弧长重采样后给出成对均方根差。除转角外，各曲线先除以自身峰值，末段宽度比较最后四分之一。差值小只说明对应趋势相近，须结合原始量值、轮廓与参考。两列排没有内部弓高样本。缺少对应关系时跳过不可靠测量。禁止为降低相似度而随机扰动。保留规律编股、刻意对称和齐剪节奏，记录依据。
