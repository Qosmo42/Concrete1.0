// Headings, comparison tables and pictures share the same lesson IDs as manual.mjs.
export const groups = [
  ['从这里开始','Getting started','editor formats library'],
  ['旋律与节奏','Melody and rhythm','notes tuplets grace meter repeats'],
  ['按乐器制谱','Instruments','staff tab chords drums'],
  ['编排整首曲子','Arranging a score','edit-selection parts lyrics header-text'],
  ['排版与交付','Layout and output','layout playback'],
  ['速查与排错','Reference and help','shortcuts trouble'],
]

// Each row pairs the screen location with the visible result.
export const reference = {
editor:[
'认清编辑页面|所在区域|能做什么|左上角曲名 ▾|新建、导入或导出文件|顶部中央 ▶|从当前播放位置试听，旁边的数字控制速度|右上角|设置曲谱信息、预览成品、保存作品|第二排标签|切换音符、小节、和弦、文本等工具|底部输入区|切换钢琴、电脑键盘和 MIDI，查看快捷键',
'Find your way around|Area|What you can do|Title menu ▾|Create, import or export a score|Play ▶|Listen and adjust the tempo beside the play button|Top right|Change settings, preview and save|Tool tabs|Switch between notes, bars, chords and text|Input panel|Choose piano, computer keyboard or MIDI and view shortcuts'],
formats:[
'按作品选模板|想写什么|建议选择|独唱或合唱|简谱，合唱再添加声部|带和声的旋律|功能简谱|弹奏伴奏提示|和弦谱|独奏或钢琴|单行五线谱、钢琴大谱表|吉他独奏或自弹自唱|吉他指弹谱、吉他弹唱谱、电吉他谱|四线谱|尤克里里谱、贝斯谱|节奏与打击乐|架子鼓谱、锣鼓谱、锣鼓合奏、非洲鼓谱、手碟谱',
'Pick a template|Goal|Template|Solo tune or choir|Numbered notation, with extra parts for a choir|Harmony above a tune|Functional notation|Accompaniment cues|Chord sheet|Solo staff or piano|Single staff or grand staff|Guitar|Fingerstyle, guitar with vocals or electric guitar|Four strings|Ukulele or bass|Percussion|Drum kit, Chinese percussion, percussion ensemble, djembe or handpan'],
library:[
'保存在哪里|操作|之后怎样打开|保存|同一浏览器、同一网站的「本机曲谱」|导出 MusicXML|工作台 → 打开本地文件，选择下载的文件|跨设备继续写|把 MusicXML 传到另一台设备，导入后另存|只发给别人看|导出 PDF 或 PNG，自己留一份可编辑文件',
'Where your score lives|Action|How to get it back|Save|Local scores on the same site and browser profile|Export MusicXML|Choose Open local file in the workspace|Switch devices|Transfer the MusicXML file, open it on the other device and save|Send a reading copy|Share PDF or PNG and keep the editable file'],
notes:[
'时值速查 · 以四分音符为一拍|按键|一个音占几拍|1 · 全音符|4 拍|2 · 二分音符|2 拍|3 · 四分音符|1 拍|4 · 八分音符|半拍，两个填满一拍|5 · 十六分音符|四分之一拍，四个填满一拍|句点 .|附点增加原时值的一半，如附点四分音符占 1.5 拍|0 · 休止|沿用当前时值，按 4 再按 0 得到半拍休止',
'Durations in quarter beats|Key|Length|1 · Whole|4 beats|2 · Half|2 beats|3 · Quarter|1 beat|4 · Eighth|Half a beat|5 · Sixteenth|A quarter of a beat|Period .|A dot adds half the original value. A dotted quarter lasts 1.5 beats.|0 · Rest|Uses the selected duration. Press 4 then 0 for an eighth rest.'],
tuplets:[
'四种相近的写法|要听到的效果|操作|一拍均分三次|先选八分音符 → 多连音 → 3代2，再输入三个音|三个音同时响|选主音 → 叠音，另加两个音高|多个音连贯演奏|多选首尾 → 连线，预览弧线两端|同一个音跨拍延长|先检查音高、八度相同，再使用同音延音线，不能把第二个音改成休止',
'Similar-looking tools|Goal|How to write it|Three equal attacks in one beat|Select eighths, then 3 in the time of 2, then enter three pitches|Three pitches together|Select a note and stack two more pitches|One continuous phrase|Select endpoints and add a slur|One held note|Check both pitch and octave before tying the notes. A rest cuts off the sound.'],
grace:[
'先选对象，再选工具|要修改的对象|看哪里|前倚音|主音左上方的小音符|后倚音|主音之后的小音符|断音、加强音、保持音|记号 → 通用|乐器专用符号|切换到对应谱型与声部，再查看记号分类',
'Choose the target first|Target|Where to look|Grace note before|Small note before the main pitch|Grace note after|Small note following the main pitch|Staccato, accent, tenuto|Marks → General|Instrument marks|Select the right template and part, then open the mark categories'],
meter:[
'先决定影响范围|需要改动|入口与检查方法|全曲初始调拍|设置 → 调号、拍号。核对谱头|只有一小节变拍|小节 → 变拍 → 只变一小节。检查下一小节|从这里变到结尾|小节 → 变拍 → 持续到结尾。若中途恢复，另设一次变拍|简谱中途转调|音符 → 转调。先录一个音检查新调下的音级|第一小节不满拍|设置 → 谱头显示 → 首小节弱起',
'Choose the scope|Change|Control and check|Opening key and meter|Settings. Check the header.|One bar only|Bars → Meter → One bar. Inspect the following bar.|Until the end|Choose the ongoing change. Add a second change to restore the old meter later.|Change key in numbered notation|Notes → Change key. Test one degree.|Short first bar|Settings → Header → Pickup'],
repeats:[
'练习 · 第三、四小节换结尾|位置|安排|第 1–2 小节|两遍共用的旋律，在段首放重复开始|第 3 小节|重复房子，长度 1 小节，房号 1，末尾放重复结束|第 4 小节|重复房子，长度 1 小节，房号 2|读谱顺序|第 1、2、3 小节，然后第 1、2、4 小节。按此顺序人工核对',
'Practice alternate endings|Location|Notation|Bars 1–2|Shared phrase with an opening repeat|Bar 3|First ending, length one bar, number 1. Close the repeat here.|Bar 4|Second ending, length one bar, number 2|Reading order|Read 1, 2, 3 and then 1, 2, 4. Check this against the printed part.'],
staff:[
'双手分开检查|检查点|预期结果|右手|先录上谱表，低音谱表保留休止|左手|点下谱表的目标拍位，确认新增符头在下方|同时起音|对照第一拍，上下两行应对齐|踏板与换页|在预览里检查踏板线和低音谱表是否完整',
'Check each hand|Check|Expected result|Right hand|Upper staff contains notes, lower staff still shows rests|Left hand|Select the beat on the lower staff and check the new notehead|Simultaneous attacks|First beats align vertically|Pedals and page turns|Inspect the lower staff and pedal line in preview'],
tab:[
'看懂指板输入|符号或操作|含义|横线|一根琴弦，先确认弦号|0|空弦发声|5 → 7|同弦从五品到七品，适合练习击弦|×|弹唱谱隐藏品位时的占位显示，检查品位开关|音符 → 单音品位|在整体隐藏品位的弹唱谱中，只显示选中音的品位',
'Read the fretboard|Sign or action|Meaning|Horizontal line|One string. Check its number first.|0|Open string|5 → 7|A hammer-on exercise on one string|×|Check whether fret numbers are hidden in the vocal chart|Individual fret|Show one selected fret while the other numbers stay hidden'],
chords:[
'练习 · 四小节和弦进行|位置|选择|第 1 小节第一拍|根音 C，大三和弦 C|第 2 小节第一拍|根音 A，小三和弦 Am|第 3 小节第一拍|根音 F，大三和弦 F|第 4 小节第一拍|根音 G，大三和弦 G|变化练习|在第 1 小节第三拍放 C/E，观察低音改变而根音不变',
'Practice four chord changes|Position|Choose|Bar 1 beat 1|Root C, major triad C|Bar 2 beat 1|Root A, minor triad Am|Bar 3 beat 1|Root F, major triad F|Bar 4 beat 1|Root G, major triad G|Variation|Put C/E on beat 3 of bar 1. Only the bass changes.'],
drums:[
'各谱型先试什么|谱型|第一步|架子鼓|试底鼓与踩镲，比较符头和位置|锣鼓、锣鼓合奏|先选乐器或声部，再输入锣鼓字|非洲鼓|同一时值换不同击法，比较显示|手碟|先确定中心音，再依次检查外围音区',
'First checks by instrument|Template|Try this first|Drum kit|Compare kick and closed hi-hat noteheads and positions|Chinese percussion or ensemble|Choose the instrument or part before entering strokes|Djembe|Keep one duration and vary the stroke|Handpan|Find the center note and test the outer tones'],

'edit-selection':[
'例子 · 复制第一拍和第四拍|步骤|检查点|点第一颗音，再开多选|工具栏进入多选模式|再点第四颗音|数量显示已选 2，第二颗音不亮|点复制并退出多选|再点目标音，避免粘贴到曲首|粘贴后多了一拍|先撤销，复核所选音符和目标小节的剩余时值',
'Copy beats one and four|Step|Check|Select note one and enable multi-select|The selection toolbar becomes active|Click note four|Two notes highlighted, note two unselected|Copy and exit multi-select|Choose a destination before pasting|An extra beat appears|Undo first. Check the selected values and the space in the destination bar.'],
parts:[
'混排还是对照|需求|做法|同一旋律显示两种谱式|对照谱视图，不需要录两次|旋律和伴奏内容不同|添加独立声部，分别选谱式和录音符|前奏暂时隐藏合唱|只改合唱声部的隐藏小节，如 1-4|只看得到一个声部|回到声部面板，点「全部声部」',
'Independent parts or parallel notation?|Goal|Control|Two views of one melody|Enable the comparison view and enter the tune once|Different tune and accompaniment|Add independent parts with their own notation|Hide the choir during an intro|Enter 1-4 for the choir only|Only one part is visible|Choose All parts in the part panel'],
lyrics:[
'检查歌词错位|看到的情况|先检查什么|第一字晚了一拍|点第一颗有词的音，再从这里匹配|第二段没有对齐|回到与第一段相同的起点，分段匹配|提示词挤占音符|把「女领」「合」移到演唱提示里|下方一行过近|排版 → 页面 → 间距 → 歌词间距',
'Check syllable alignment|Symptom|First check|Late first syllable|Start matching at the first sung note|Second verse shifted|Start both verses on the same note and match separately|Cue consumes a note|Put Solo or Choir in the singer cue field|Lines collide|Layout → Page → Spacing → Lyric spacing'],
'header-text':[
'谱头各项怎么填|字段|示例和作用|曲谱标题|四拍练习，显示在页面中央|作者|用 / 隔开作词和作曲，分行显示|速度表情|优美 亲切地，提示演奏风格|速度数值|控制试听快慢，与表情文字分开设置',
'Header fields|Field|Example or effect|Title|Centered above the music|Author|Separate the lyricist and composer with / for two lines|Expression|Dolce is a style instruction|Tempo|Set a numerical playback speed independently'],
layout:[
'排版调整顺序|问题|优先调整|数字或和弦挤在一起|页面 → 每行小节。先从 6 减至 4，填 0 恢复自动|歌词互相压住|页面 → 间距 → 歌词间距|两行谱距离太近|页面 → 行距，再核对下一页|副歌单独换页|分行 → 添加分行规则，填写起始小节并勾选分页|每行看起来参差不齐|节奏均匀用等分，密集段落用自适应',
'Layout checklist|Problem|Try first|Crowded digits or chords|Reduce bars per line from 6 to 4. Use 0 for automatic layout.|Overlapping verses|Page → Spacing → Lyric spacing|Systems too close|Increase line spacing and check the next page|Start chorus on a new page|Add a line rule for the start bar and enable a page break|Uneven widths|Use equal spacing for similar rhythms and automatic layout for dense passages'],
playback:[
'该导出哪一种文件|格式|适合的用途|MusicXML|继续编辑或跨设备备份，导入后核对排版|PDF|按纸张尺寸打印，检查页码、末行和跨页连线|PNG|发送谱面图片|MIDI|交给编曲软件处理音高和节奏|WAV|分享试听音频，无法直接还原乐谱',
'Choose an export|Format|Best for|MusicXML|Editable backups. Check layout after import.|PDF|Printing. Inspect page numbers and continuations.|PNG|Sharing an image of the music|MIDI|Sequencing notes and durations|WAV|Listening, without editable notation'],
shortcuts:[
'默认键位速查|按键|作用|A S D F G H J|依次输入 1 2 3 4 5 6 7|1 2 3 4 5|全、二分、四分、八分、十六分音符|0|按当前时值录休止符|. 和 -|附点与增时线|[ 和 ]|降低、升高一个八度|W|默认升半音，反斜杠切换升降模式|← 和 →|上一个、下一个音符|Tab|下一小节|空格 / C|播放或停止 / 从头播放|Ctrl 或 ⌘ + C / V|复制 / 粘贴|Ctrl 或 ⌘ + Z|撤销，加 Shift 重做|Ctrl 或 ⌘ + S|保存|Esc|退出当前操作',
'Default shortcut list|Key|Result|A S D F G H J|Enter degrees 1 through 7|1 2 3 4 5|Whole, half, quarter, eighth, sixteenth|0|Rest at the current duration|. and -|Dot and extension line|[ and ]|Lower and raise one octave|W|Raise by a semitone. Backslash changes the direction.|← and →|Previous and next note|Tab|Next measure|Space / C|Toggle playback / play from the beginning|Ctrl or ⌘ + C / V|Copy / paste|Ctrl or ⌘ + Z|Undo. Add Shift to redo.|Ctrl or ⌘ + S|Save|Esc|Exit the current action'],
trouble:[
'按现象排查|现象|处理顺序|只能看，无法输入|先找右上角「编辑」。只读嵌入需由网站开放编辑权限|按 3 没出现音符|3 选择时值，D 才录入第三级音|按键变成了歌词|退出文本框，点谱面，切到英文输入法|新音落在错误声部|切回全部声部，点正确谱表上的拍位|找不到保存文件|先检查原浏览器和网站，再查下载目录中的 MusicXML',
'Find the symptom|Problem|Try this|Cannot edit|Look for Edit at the top right. A read-only host must enable editing.|3 adds no pitch|3 chooses a duration. D enters degree three.|Keys type lyrics|Leave the field and click the score using a Latin keyboard.|Wrong part|Show all parts and select the target staff and beat.|Missing saved work|Check the original site and browser profile, then look for MusicXML downloads.'],
}

// Picture, placement after step (0 = before), and bilingual reading cue.
export const pictures = {
editor:[['editor',2,'对照前两小节。蓝色输入光标应停在第三小节，右上角绿色按钮用于保存。','Check the two bars. The blue caret is in bar three. Save with the green button.'],['formats',1,'输入曲名后，点击模板区左上角的「简谱」。','Enter a title, then click the first template in the top left.']],
formats:[['formats',0,'填写曲名，再从下方的 15 个模板选一个。','Name the score, then select one of the 15 templates.']],
library:[['library',2,'已保存的练习谱会出现在「本机曲谱」，点曲名重开。','Select the title in the local library to reopen the exercise.'],['playback',3,'打开左上角曲名菜单，选择 MusicXML 保留可编辑副本。','Open the title menu and choose MusicXML for an editable copy.']],
notes:[['notes',1,'绿色高亮的 1/4 是当前时值。换成 1/8 后，接下来的音符或休止都占半拍。','The green quarter is active. Choose an eighth for a half-beat note or rest.'],['piano',2,'白键数字是音级。先选择时值，再点击音级。','Select duration first, then click a numbered white key.']],
tuplets:[['tuplets',1,'第一项 3代2 把三个八分音符放进两个八分音符的时长。','Choose the first ratio for three eighths in the time of two.'],['three',1,'看第一个音组上方的小 3。后面的 4、5 和休止符各占一拍。','The small 3 marks the group. Degrees 4, 5 and the rest each take a beat.'],['stack',2,'在叠音面板分别选择音级、八度和变音。','Choose a degree, octave and accidental for the added note.'],['slur',3,'从 1 连至 4，弧线跨过中间的 2 和 3。','The slur joins degrees 1 and 4 across the two intervening notes.']],
grace:[['grace',1,'主音 3 的左上方是前倚音 2。','The small 2 before the main 3 is a grace note.'],['marks',2,'点「记号」后先选分类，再点下方的具体符号。','Choose a category above the row of marks.']],
meter:[['bars',1,'在「小节」里找 4/4 图标的「变拍」。旁边的「变速」控制速度。','Meter is the 4/4 tool. The adjacent tool changes tempo.'],['meter',2,'选 2/4、只变一小节，再点「添加」。','Select 2/4 and the single-bar option, then press Add.']],
repeats:[['bars',1,'反复起止在左侧。「重复房子」使用带横线的 1. 图标。','The repeat barlines are on the left. The bracket marked 1. opens the ending tool.'],['repeats',2,'长度按小节数计算。房号决定第几遍经过这里。','Length counts bars. The number determines which pass uses this ending.']],
staff:[['staff',1,'右手已录入两个小节，左手仍显示休止。下一步在下谱表选拍位。','Two bars are filled on the upper staff. Select a beat on the lower staff next.']],
tab:[['tab',1,'先看左侧弦号，再沿同一根弦找到目标品位。','Check the string on the left and follow it across to the fret.'],['hammer',3,'同弦五品到七品，工具栏选中击弦后，谱面显示连接弧线。','A hammer-on connects fret 5 to fret 7 on the same string.']],
chords:[['chords',1,'先点顶行 C，再选三和弦区的 C。上方「低音」用来设置转位。','Choose C on the root row and then the C triad. Bass selects the inversion.']],
drums:[['drums',1,'底部鼓垫按击奏位置区分。图中选中的是踩镲。','Each pad represents a sound. The hi-hat is highlighted.'],['rhythm',1,'对比练习：底鼓、踩镲交替两次，观察符头和高度。','Compare alternating kick and hi-hat strokes by notehead and height.']],
'edit-selection':[['selected',1,'蓝色高亮标出第一颗和第四颗音，两个端点之间的音没有被选中。','Only the first and fourth notes are highlighted.'],['edit-selection',1,'「已选 2」右侧依次为复制、粘贴和删除。','The two-note selection is followed by copy, paste and delete.']],
parts:[['parts',3,'选中合唱声部，在「隐藏小节」输入 1-4。','Select the choir part and enter 1-4 in the hidden bars field.']],
lyrics:[['lyrics',1,'在文本区输入第一段歌词，再点右下角的自动匹配。','Enter the first verse and apply automatic matching at the bottom right.'],['verse',2,'检查「春」和「白」是否都在第一个 1 下方。棕色的「女领」是演唱提示。','The first syllable of each verse sits under degree 1. The brown label is the singer cue.']],
'header-text':[['header-text',1,'作者栏用斜杠分隔，右对齐开关在下方。','Use a slash between credits and enable right alignment below.'],['credits',2,'左侧是速度和表情，右侧是两行词曲署名。','Tempo and expression are on the left, two lines of credits on the right.']],
layout:[['layout',1,'「排版 → 页面」中展开「间距」，分别控制歌词、声部和和弦的留白。','Expand Spacing under Layout → Page to adjust verses, parts and chords independently.']],
playback:[['trouble',1,'预览时右上方显示「编辑」，点它回到输入模式。','Use Edit at the top right to return from preview.'],['playback',2,'曲名菜单中的五种导出格式。','Five export options in the title menu.']],
shortcuts:[['shortcuts',3,'底部「快捷键」打开设置。选「音符」可核对时值按键，保存后生效。','Open Shortcuts from the bottom panel. Choose Notes to inspect duration keys and save changes.']],
trouble:[['trouble',1,'看右上角。如果显示「编辑」，当前就在预览状态。','If Edit appears at the top right, you are in preview.']],
}

export const headings = {
editor:['新建四拍练习|用键盘输入两小节|试听并重新打开','Create a practice score|Enter two bars|Listen and reopen'],
formats:['简谱与和弦谱|五线谱与弦乐谱|打击乐谱','Melody and chords|Staves and strings|Percussion'],
library:['创建或打开|找到本机曲谱|导出备份','Start or open|Find local scores|Back up a copy'],
notes:['选择时值|输入音高和休止|练习不同节奏','Set the duration|Enter notes and rests|Try mixed rhythms'],
tuplets:['把一拍分成三份|在同一拍叠写多个音|给乐句加连线','Divide a beat in three|Stack simultaneous pitches|Connect a phrase'],
meter:['选择变更位置|临时改成 2/4|让第一小节弱起','Select the starting bar|Insert one bar of 2/4|Enter a pickup'],
staff:['选谱表与音高|分开录左右手|检查两手对位','Choose the staff|Enter each hand|Check alignment'],
tab:['定位弦和品|只显示一个品位|练习同弦击弦','Locate the string and fret|Show one fret|Play a hammer-on'],
chords:['输入第一个 C 和弦|完成四小节进行|写出转位和弦 C/E','Enter a C chord|Complete the progression|Write C/E'],
drums:['敲出第一小节|切换声部与击法|试听手碟音区','Play one bar|Switch parts and strokes|Test handpan tones'],
grace:['添加和修改倚音|叠加演奏记号|选择删除对象','Edit grace notes|Combine marks|Remove the right object'],
repeats:['标记反复起止|设置两种结尾|检查反复读法','Set the repeat signs|Create alternate endings|Read through the repeat'],
'edit-selection':['核对选择数量|复制到目标位置|修正误操作','Count selected notes|Copy to a new location|Undo a mistake'],
lyrics:['匹配第一段|对齐第二段|添加领唱与合唱提示','Match the first verse|Align the next verse|Add singer cues'],
'header-text':['填写词曲署名|添加速度表情|检查谱头留白','Enter the credits|Add an expression|Check the header'],
parts:['添加独立声部|显示两种谱式|局部隐藏声部','Add a part|Show two notations|Hide selected bars'],
layout:['调整整页密度|为副歌换行|指定分页位置','Set page density|Break before a chorus|Start a new page'],
playback:['试听和预览|选择交付格式|打开文件复核','Listen and preview|Choose a format|Check the export'],
shortcuts:['练习混合时值|区分播放与复制|修改键位','Try mixed durations|Play or copy?|Remap a key'],
trouble:['工具栏不见了|导入后样式变化|本机曲谱找不到','Missing tools|Layout changed on import|Missing local scores'],
}
