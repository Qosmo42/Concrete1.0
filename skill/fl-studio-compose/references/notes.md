# 原生音符与 Sampler 操作

`notes.read/write` 访问 FL 的真实 Pattern 音符池，不是 agent 保存的 MIDI 缓存。可读既有内容；写入按一个通道替换，保留同 Pattern 其他通道。

## 读取与定位
```powershell
fl-agent channel list --pid 1234
fl-agent notes read --pid 1234 --json '{"pattern":1,"channel":0,"offset":0,"limit":2048}'
```
- `pattern` 从 1 起，`channel` 从 0 起。省略 pattern 使用当前 Pattern；读取省略 channel 返回所有通道。
- `position_ticks/length_ticks` 是工程 ticks；读取 `ppq` 再换算四分音符／小节。不要把 ticks 当秒或 Playlist 的小节编号。
- `key` 为 FL 原生/MIDI 音高编号，0..127 是标准 MIDI 范围，FL 另支持到 131。
- 读取返回全部表达属性、原始 `raw` 字节、临时 `ordinal` 和音符池 `fingerprint`。ordinal 不是跨修改的持久 ID。
- `has_more=true` 时继续分页。fingerprint 覆盖整个 Pattern 池，不只是这一页或这个通道；编辑期间发生其他通道的变化也会让它失效。

## 安全的替换流程
1. 读取目标通道所有页，保留其 raw 和属性。
2. 在内存中编辑结果。不要丢掉不想修改的音符：write 是替换，不是追加。
3. 用读取时的 `expected_fingerprint` 调用 write。
4. 重新读取，比较数量、时间、音高与 raw/表达属性。遇到 `STALE_NOTE_POOL` 重新读取并合并人类修改，不盲目重试旧内容。

```json
{
  "pattern":1,
  "channel":0,
  "expected_fingerprint":"从读取结果复制的64位指纹",
  "notes":[{"position_ticks":0,"length_ticks":96,"key":60,"velocity":0.75}]
}
```
新音符必须明确位置、时值和音高；读取的 notes 数组可以直接回传，readonly 的 native_channel/ordinal 不作为写入目标。原始 raw 保留未解释的标志，参数会按 FL 的 1/128 步长量化。

- 音符 pan 是 0..1，中心 0.5；不是通道声像的 -1..1。
- velocity/release/filter_cutoff/filter_resonance 为 0..1。pitch_offset_native 保留 FL 原生单位，不能擅自标为 cents。
- color 0..15、group、slide、porta、muted、selected、repeats 可读写。
- `step=true,length_ticks=0` 是原生步进事件，不是坏时值；普通音符长度必须大于零。
- 每次最多替换 16000 音符；整个 Pattern 写入后总数不得超过 100000。读取有分页和更大的池上限；大型任务拆分时每步都重读指纹。
- 原生访问使用 FL 自身的工程临界区，繁忙时返回 PROJECT_BUSY；稍后重新读取再尝试，不强制等待或盲目重放。写入调用 FL 的修改通知并检查 dirty flag，但不能据此宣称工程已保存或渲染、GUI 与播放链已经完整验收。

## 空 Sampler 生命周期
```powershell
fl-agent channel add --pid 1234
fl-agent channel remove --pid 1234 --json '{"index":1}'
```
add 只创建空 Sampler，不选择它、不打开编辑器；它不等于插件或音频素材加载。remove 是破坏性操作，不保证撤销，先确认索引与内容。内部名称可能有非 ASCII 解码问题，不猜测损坏的名称。

## 能力边界
目前仍不能通过 CLI 保存／重开工程、完整编辑 Playlist、渲染整曲或分轨、加载素材／预设或编辑 Patcher 等。任务必须包含这些步骤时报告具体阻塞，不用外部合成或 GUI 操作代替。
