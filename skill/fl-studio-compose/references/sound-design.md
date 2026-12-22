# 声音设计、选材与采样

## 选音色的顺序
1. 明确角色、音域、动态和时间占用：低频、节奏、和声、主题、空间或过渡。
2. 搜索本地素材／预设，试听其起音、主体、尾音和实际音量；名称不是品质证据。
3. 在音乐语境中判断。单独试听很大的音色可能占满混音；轻薄音色可能更合适。
4. 调整包络、滤波和层间分工，再添加效果。分层应提供互补而不是重复堆能量。

## 自带工具的任务定位
- 3x Osc：基础振荡器、简单减法式音色、分层和基础低频。
- Sytrus：FM／RM／加法与路由；操作前核实算子及矩阵语义，不把所有参数当线性音量。
- Harmor：加法与重合成，按实际授权和参数暴露情况使用。
- FLEX：预设型声源，依赖可用内容包；本地有文件不等于可以下载所有内容。
- FL Keys：键盘角色与快速写作；效果链不能替代演奏力度和声部设计。
- DirectWave／Sampler／切片工具：区分 sample source、root note、key mapping、播放方式和拉伸设置。
- Patcher：乐器、效果与调制图；节点存在不等于正确连线。

这里只说明适用任务，不证明当前 CLI 已能加载或编辑它们。查看 `plugin.add/preset/state` 与 `patcher.graph`。

## 包络、调制与低频
- Attack、decay、sustain、release 是不同过程；sustain 通常是水平，不是时间。音符时值与 release 共同决定重叠。
- 滤波截止频率、共振和包络影响可听谐波与瞬态，不能用“越亮越好”统一优化。
- FM index／算子频率比、谐波和非谐波关系影响音色，参数调整需结合具体合成器架构。
- 低频分层检查相位、音符长度和节奏角色。宽立体声与极低频结合要谨慎；并非所有贝斯都必须单声道，但需检查单声道兼容。

## 音频编辑
- 切片先辨认瞬态与音乐分句；无节奏的素材不要强行按等长网格切。
- 拉伸的速度匹配与调性调整是独立维度。不同算法对鼓瞬态、人声和持续音有不同副作用。
- Newtone 的音高校正不能机械抹除所有滑音和表达；Edison 编辑要核实选区、破坏性修改及源文件关系。
- 不移动／覆盖用户原素材；预览使用新文件，不自动归一化音量。

## 素材命令
```powershell
fl-agent assets index
fl-agent assets search "kick" --type audio --limit 20
fl-agent assets get RESOURCE_ID
fl-agent assets preview RESOURCE_ID --output C:\Music\previews\kick.wav --duration 5
```
使用返回的 ID／路径，不猜名称。预览仅处理已有音频，`rendered_by_fl=false`，不能冒充 FL 工程导出。
