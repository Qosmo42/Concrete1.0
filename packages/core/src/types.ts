// 编辑器 SDK 公共类型。业务层只依赖这个文件里的定义。

export type NoteType = 'whole' | 'half' | 'quarter' | 'eighth' | '16th' | '32nd' | '64th'
export type Accidental = '' | '#' | 'b' | 'natural' | '##' | 'bb'
export type NoteKind = 'note' | 'rest' | 'rhythm'

export interface OrnamentStyle {
  size?: number
  color?: string
}

// 连线：tie=同音连线（合并时值），slur=连音线（演奏法）
export interface NoteConnection {
  type: 'tie' | 'slur'
  // start=起点，stop=终点，continue=中间延续
  number: number
  role: 'start' | 'stop' | 'continue'
}

// 和弦标记的结构化数据（保留 chordSymbol 文本以兼容）
export interface ChordMark {
  root: string
  quality: string
  bass: string
  // 音名(named) / 级数(degree) 两种显示
  display: 'named' | 'degree'
  // 节奏型标注，如 "↓ ↑↓"
  rhythm: string
  // 吉他指法（弦:品位）
  fingering: string

  mark?: '' | 'sustain' | 'rest'
}

// 小节反复类型（内容复制型）
export interface MeasureRepetition {
  kind: 'motif' | 'one-bar' | 'two-bar'
  source: number
}

// 反复术语（带跳转目标）
export interface RepeatTerm {
  kind: 'segno' | 'skip' | 'coda' | 'ds' | 'dc' | 'fine' | 'ds-fine' | 'ds-coda' | 'dc-fine' | 'dc-coda'
  label: string
}

// 装饰音的临音设置（波音/颤音/回音）
export interface NeighborTones {
  upper: Accidental
  lower: Accidental
}

// 行级排版覆盖
export interface LineOverride {
  measureNumber: string
  layout: 'follow' | 'auto' | 'equal'
  lyricMode: 'follow' | 'aligned' | 'free'
  measuresPerLine: number
  afterSpacing: number
  partSpacing: number
  indent: number
  pageBreak: boolean

  // 行背景色（整行和弦带底色，空/未设为不填色）
  background?: string
  // 行首歌词行前缀（按歌词行号索引，如 {0:'1,2', 1:'2'}）
  lyricMarks?: Record<number, string>
}

// 分类字体样式
export interface FontStyle {
  family: string
  size: number
  weight: 'normal' | 'bold'
  color: string
  italic?: boolean
}

// 动态谱音轨片段（对齐/分割）
export interface AudioClip {
  id: string
  trackId: string
  startSec: number
  endSec: number
  positionSec: number
}

// 播放设置
export interface PlaybackSettings {
  bpm: number
  // 预备拍小节数（0=关闭）
  countIn: number
  // 分声部音色（MIDI program）
  instruments: Record<string, number>
  // 试听移调（半音，仅播放不改谱）
  transpose: number
}

// 功能标识：权限/开关细化到这一级，业务层按需要注入配置。
export type FeatureId =
  | 'note.pitch'
  | 'note.duration'
  | 'note.dot'
  | 'note.rest'
  | 'note.chord'
  | 'note.tuplet'
  | 'note.grace'
  | 'note.ornament'
  | 'note.tie'
  | 'note.slur'
  | 'note.accidental'
  | 'note.chordMark'
  | 'note.input'
  | 'lyric.basic'
  | 'lyric.multiline'
  | 'lyric.smart'
  | 'measure.structure'
  | 'voice.multipart'
  | 'view.mixedNotation'
  | 'score.import'
  | 'score.export.musicxml'
  | 'score.export.pdf'
  | 'score.export.midi'
  | 'play.single'
  | 'play.full'
  | 'edit.undo'
  | 'style.custom'
  | 'dynamicScore'
  | 'measure.repeat'
  | 'measure.tempo'
  | 'chord.advanced'
  | 'guitar.rhythm'
  | 'style.advanced'
  | 'score.share'
  | 'edit.clipboard'

export interface FeatureRule {
  enabled: boolean
  // 业务自定义权限码；undefined 表示不需要授权。是否收费由业务层决定，SDK 不内置收费逻辑。
  entitlement?: string
  // 未启用或无权限时展示给用户的提示文案。
  lockedHint?: string
}

export type FeatureMap = Partial<Record<FeatureId, FeatureRule>>

export interface FeatureDecision {
  allowed: boolean
  reason?: 'disabled' | 'entitlement-required'
  hint?: string
}

// 浏览器能力检测：业务层拿到 reasonCode 后决定如何提醒用户。
export type CapabilityId =
  | 'dom'
  | 'webAudio'
  | 'midi'
  | 'localFonts'
  | 'clipboard'
  | 'storage'
  | 'fileSystem'
  | 'xmlParser'
  | 'svg'
  | 'videoEncode'

export interface CapabilityResult {
  id: CapabilityId
  supported: boolean
  reasonCode?: string
  message?: string
}

export interface CompatReport {
  supported: boolean
  capabilities: CapabilityResult[]
  unsupported: CapabilityResult[]
  summary: string
}

export interface JianpuView {
  degree: number
  accidental: Accidental
  octaveDot: number
}

export interface ChordTone {
  string?: number
  fret?: number
  step: string
  alter: number
  octave: number
}

export interface GraceNote {
  string?: number
  id: string
  step: string
  alter: number
  octave: number
  type: NoteType
  // 前倚音/后倚音（后倚音用 grace slash 表示，简化为标记）
  position: 'before' | 'after'

  // pending = 还没选音高，谱面不画小符头，只画空框。
  pending?: boolean
}

export interface EditorNote {
  id: string
  kind: NoteKind
  step: string
  alter: number
  // 显式变音记号显示（natural/##/bb 等，空=跟随 alter）
  accidentalDisplay: Accidental
  octave: number
  duration: number
  divisions: number
  type: NoteType
  dots: number
  lyric: string
  // 同一时刻多音（MusicXML <chord>）
  chord: ChordTone[]
  // 多连音比例，如 { actual: 3, normal: 2 } 表示"3 代 2"
  tuplet: { actual: number; normal: number } | null
  // 倚音
  grace: GraceNote[]
  // 演奏记号：trill / mordent / turn / staccato / accent 等；数组顺序 = 同音叠加时由下往上的层序
  ornaments: string[]
  // 单个记号的样式（大小倍率 / 颜色），按记号名索引
  ornamentStyles?: Record<string, OrnamentStyle>
  // 力度楔形跨越的同声部音符间隔数，缺省时连至下一音。
  hairpinSteps?: number
  // 装饰音的上下临音变音记号
  neighborTones: NeighborTones | null
  // 连线（tie/slur）
  connections: NoteConnection[]
  // 和弦标记（文字层，独立于实际音符）
  chordSymbol: string
  // 结构化和弦标记
  chordMark: ChordMark | null
  // 歌词行（第一行与 lyric 同步）
  lyricCue?: string
  lyricLines: string[]
  // 五线谱：符干方向
  stem: 'up' | 'down' | 'none' | null
  // 五线谱：符杠编号（begin/continue/end，连续同号为一组）
  beam: { number: number; type: 'begin' | 'continue' | 'end' } | null
  // 五线谱：声部层（1~4）
  voice: number
  // 八度线 8va / 8vb（type=up/down，size=8/15）
  octaveShift: { type: 'up' | 'down'; size: 8 | 15 } | null
  // 六线谱：弦号（1=最细高音 E，6=最粗低音 E）
  string: number | null
  // 六线谱：品位（0=空弦）
  fret: number | null
  fretVisible?: boolean
  // 六线谱：左手指法（1=食指 2=中指 3=无名指 4=小指 0=拇指）
  fingering: number | null
  // 六线谱：拨/扫弦方向（down/up）
  stroke: 'down' | 'up' | null
  // 六线谱：扫弦覆盖的弦区（from=起始弦、to=结束弦，含端点；单音为 null）
  strokeSpan: { from: number; to: number } | null
  // 简谱增时线数量
  extraLines: number
  // 音型重复/小节反复来源（-1=无）
  repeatSource: number
  // 和弦占位（B92）：true=空占位框，尚未落实际和弦
  chordPlaceholder: boolean
  // 只为挂和弦补出来的占位休止（空小节写和弦时自动补齐）：简谱/五线谱照常画，

  chordHolder: boolean
  // 可疑/低置信音符标记：导出为 data-uncertain="true"，渲染时标黄
  uncertain?: boolean
}

export interface ClefInfo {
  sign: 'G' | 'F' | 'C' | 'percussion' | 'TAB' | 'none'
  line: number
  clefOctaveChange?: number
}

// slash / slash-double 是「重复省略」记号：整小节用斜杠代替前一小节 / 前两小节的内容，
// 渲染时该小节的数字不显示，只画斜杠（数据仍保留，撤销可恢复）。
export type BarlineStyle = 'single' | 'single-left' | 'double' | 'final' | 'light-heavy' | 'repeat-left' | 'repeat-right' | 'repeat-both' | 'slash' | 'slash-double' | 'dashed'

export interface MeasureRepeat {
  style: BarlineStyle
  times?: number
}

export interface MeasureEnding {
  // 谱面显示文字（含结尾的点）："1." / "1-5." / "结束句"
  label: string
  // 覆盖小节数（横线长度），>=1
  length: number
  // 结束句：首次经过时跳过，D.S./D.C. 回跳后演奏
  stop: boolean
  // 结尾封口：横线右端的封口竖线
  closed: boolean
}

export interface EditorMeasure {
  id: string
  number: string
  notes: EditorNote[]
  // 小节线样式（含反复线）
  barline: MeasureRepeat | null
  // 房号（第几房子）
  ending: MeasureEnding | null
  // 速度标记文字，如 "Allegro"
  tempoMark: string
  // 本小节谱号变化（五线谱），null 表示沿用声部默认
  clef: ClefInfo | null
  // 本小节调号变化（fifths），null 表示沿用全局
  keyChange: number | null
  // 本小节拍号变化，null 表示沿用全局
  timeChange: { beats: number; beatType: number } | null
  // 六线谱：变调夹品位（0=无）
  capo: number
  // 散拍（无拍号约束）
  rubato: boolean

  freeTime: boolean
  // 反复术语
  repeatTerms: RepeatTerm[]
  // 内容复制型反复
  repetition: MeasureRepetition | null
  // 曲中速度变化（BPM），null=无
  tempoBpm: number | null
  // 多次重复次数（×N），null=不重复
  repeatCount: number | null
  // 起始/终止线等扩展小节线数据属性
  barlineData: Record<string, string>
  // 和弦谱：本小节是否跳过（B72）
  chordColor?: string
  chordSkip: boolean
  // 弱起小节（MusicXML implicit="yes"）：只按实际音符拍数排版/占位，不按拍号补空拍
  pickup?: boolean
  // 低音踏板记号（Piano 大谱表每小节起始 Ped.）
  pedal?: boolean
}

export type NotationType = 'jianpu' | 'staff' | 'tab'

export interface EditorPart {
  id: string
  name: string
  measures: EditorMeasure[]
  // 乐器名（MIDI 音色）
  instrument: string
  // 音量 0~100
  volume: number
  // 是否显示在谱面
  visible: boolean
  // 谱式：简谱 / 五线谱 / 六线谱（混排时各声部可不同）
  notation: NotationType
  // 分组名（如"弦乐组"），用于连谱号/子分组的显示
  group: string
  // 连谱号：brace(花) / bracket(直) / none
  bracket: 'brace' | 'bracket' | 'none'
  // 子分组名
  subgroup: string
  // 排序序号
  order: number
  // 名称是否显示在谱面
  showName: boolean
  // 拓展旋律/自由旋律标记
  melodyKind: 'normal' | 'extension' | 'free'
  // 局部隐藏的小节序号（B50）
  localHiddenMeasures: number[]
  // 对照谱（视图派生，存这里仅为 UI 状态，不写 XML）
  compareNotation: NotationType | null
  // 对照谱八度偏移（B57）：-1 低八度 / 0 同度 / 1 高八度
  compareOctave: -1 | 0 | 1
  // 拓展旋律：依附的主声部 ID（B51）
  extensionParent: string
  // 自由旋律：自由定位（B52）
  freePosition: { x: number; y: number }
  // 自由旋律样式（P5）：字号/颜色
  freeStyle?: { fontSize: number; color: string }
  // 拆分声部（P5）：依附的主声部 ID（空=非拆分子声部）
  splitParent?: string
  // 拆分声部生效范围：主声部小节索引 [start, end]（0 起、含首尾）
  splitRange?: { start: number; end: number } | null
  // 同段拆分里的层序：0 = 紧贴主声部下方第一层，1 = 再下一层
  splitOrder?: number
}

// 对照谱：同一份音符的另一种谱式显示（视图派生，不额外存数据）
export interface PartView {
  partId: string
  notation: NotationType
}

export interface AudioClipData {
  id: string
  trackId: string
  startSec: number
  endSec: number
  positionSec: number
}

export interface AudioTrack {
  id: string
  name: string
  // 真实音频数据（base64 或对象 URL 引用）
  sourceUrl: string
  // 该音轨的片段
  clips: AudioClipData[]
  // 起始偏移（秒），用于与谱面音符对齐
  offsetSec: number
  // 是否静音
  muted: boolean
  // 是否独奏
  solo: boolean
  // 音量 0~100
  volume: number
  // 波形采样（归一化 0~1），用于绘制；空数组表示未加载音频
  waveform: number[]
}

export type InstrumentKind = 'guitar' | 'ukulele' | 'bass'

export interface GuitarSettings {
  // 品位数字显示：true=全部显示数字，false=按指法点或空弦显 ×
  showFretNumbers: boolean
  // 乐器：决定弦数（吉他 6 弦、尤克里里/贝斯 4 弦）与默认调弦
  instrument: InstrumentKind
  // 调弦（从最低弦到最高弦的 MIDI 音高，索引 0 = 最末一根弦）
  tuning: number[]
  // 对照显示：不显示 / 简谱 / 五线谱（高 8 度）
  compare: 'none' | 'jianpu' | 'staff8'
  // 时值线位置：随音符 / 指板底部
  stemPosition: 'note' | 'bottom'
  // 和弦框每拍默认显示
  chordBoxEveryBeat: boolean
  // 独立吉他谱大括号
  bigBrace: boolean
}

export interface ChordBoxStyle {
  background: string
  border: string
  fontSize: number
  color: string
}

export interface DynamicScoreState {
  tracks: AudioTrack[]
  // 横向滚动 / 纸张排版
  mode: 'scroll' | 'paper'
  // 光标颜色
  cursorColor: string
  // 光标粗细（px）
  cursorWidth: number
  // 小节背景高亮
  highlightMeasure: boolean
  // 小节背景颜色
  measureBackground: string
  // 视频比例：原始 / 16:9 / 9:16 / 4:3 / 3:4 / 1:1
  videoRatio: string
  // 水印文字
  watermark: string
  // 水印样式
  watermarkFont: FontStyle | null
  // AB 重复区间（拍号位置），null 表示全程
  loopRange: { startBeat: number; endBeat: number } | null
  // 6 步制作流程当前步骤（0~5），仅 UI 引导
  step: number
}

export interface LayoutStyle {
  // 每行最多小节数（0=自动）
  measuresPerLine: number
  // 正文字号（像素）
  fontSize: number
  // 是否显示页码
  showPageNumber: boolean
  // 水印文字（空=无）
  watermark: string
  // 纸张：A4 / Letter
  paper: 'A4' | 'Letter'
  // 行距系数
  lineSpacing: number
  // 宽度模式：auto(自适应) / equal(行内等分)
  widthMode: 'auto' | 'equal'
  // 最后一行不铺满
  lastLineRagged: boolean
  // 行级覆盖
  lineOverrides: LineOverride[]
  // 分类字体样式
  fonts: Partial<Record<'title' | 'subtitle' | 'note' | 'lyric' | 'chord' | 'header' | 'annotation', FontStyle>>
  // 小节序号：频率(0=不显示,1=每行,2=每小节,5=每5小节)、形式、字体
  measureNumberFrequency: number
  measureNumberForm: 'plain' | 'bracket' | 'boxed'
  // 房号样式
  endingFont: FontStyle | null
  // 变音记号样式
  accidentalBold: number
  accidentalGap: number
  // 间距
  partSpacing: number
  lyricGap: number
  chordGap: number
  pageMargin: number
  headerGap: number
  headerIndentLeft: number
  headerIndentRight: number
  // 页面背景
  pageBackground: string
  // 水印扩展
  watermarkImage: string
  watermarkOpacity: number
  watermarkAngle: number
  watermarkTiled: boolean
  // 页码样式
  pageNumberFont: FontStyle | null
}

export interface Annotation {
  id: string
  // 类型：段落名/演奏提示/乐器提示/自由文本
  kind: 'section' | 'performance' | 'instrument' | 'free'
  text: string
  // 绑定的小节序号（自由文本可为 0 表示不绑定）
  measureNumber: number
  // 自由定位（仅 free 类型）
  x: number
  y: number
  // 单独样式（覆盖全局 annotation 字体）
  font: FontStyle | null
  // 挂到扩展旋律行（PN 等），不按主谱小节定位
  placement?: 'extension'
  // 存在该属性时显示为和弦谱的段落标签。
  sectionColor?: string
}

export interface EditorScore {
  title: string
  // 副标题与作者
  subtitle: string
  author: string
  authorAlign: 'left' | 'right'
  divisions: number
  fifths: number
  tonic: string
  beats: number
  beatType: number
  // 全局速度 BPM
  bpm: number
  // 和弦显示形式
  chordDisplay: 'named' | 'degree'
  parts: EditorPart[]
  style: LayoutStyle
  // 动态谱状态（持久化到 work data-*）
  dynamic: DynamicScoreState | null
  // 播放设置
  playback: PlaybackSettings
  // 文字标注
  annotations: Annotation[]
  // 歌词输入方式：与音符对应输入 / 整行自由输入
  lyricMode: 'aligned' | 'free'
  // 歌词行标注（C07）：按歌词行号索引
  lyricAnnotations: Record<number, string>
  // 歌词行数（谱级）：空谱还没有音符时点「歌词」也要铺出带子，音符上存不了行数
  lyricLineCount: number
  // 六线谱设置
  guitar: GuitarSettings
  // 和弦框样式
  chordBox: ChordBoxStyle
  // 谱头显示：调号/拍号/速度是否显示（B16/B58/B76）
  headerDisplay: {
    expression?: string
    showMeterChanges?: boolean
    showKey: boolean
    showTime: boolean
    showTempo: boolean
    showOnFirstLineOnly: boolean
    guitarTimeAfterClef: boolean
    chordScoreOwnTime: boolean
  }
  // 整谱类型转换记录（B60）：记录原始谱式以便回溯
  scoreType: string
}

export interface ValidationIssue {
  measureId: string
  measureNumber: string
  beats: number
  expectedBeats: number
  message: string
}
