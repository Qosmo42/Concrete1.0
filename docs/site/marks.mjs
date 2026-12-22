// Persisted IDs stay identical across both locales. Pinyin identifies instrument-specific techniques.
export const groups = {
  通用: 'General',
  动态: 'Dynamics',
  钢琴: 'Piano',
  古筝: 'Guzheng',
  二胡: 'Erhu',
  琵琶: 'Pipa',
  竹笛: 'Dizi',
  吉他: 'Guitar',
  尤克里里: 'Ukulele',
  贝斯: 'Bass',
  鼓: 'Drums',
  手碟: 'Handpan',
}
export const terms = {
  staccato: 'Staccato',
  accent: 'Accent',
  'extra-accent': 'Strong accent',
  tenuto: 'Tenuto',
  sustain: 'Sustain',
  mordent: 'Mordent',
  'inverted-mordent': 'Inverted mordent',
  'long-mordent': 'Long mordent',
  'long-inverted-mordent': 'Long inverted mordent',
  turn: 'Turn',
  'reverse-turn': 'Inverted turn',
  arpeggio: 'Arpeggio',
  trill: 'Trill',
  tremolo: 'Tremolo',
  breath: 'Breath mark',
  ritardando: 'Ritardando',
  accelerando: 'Accelerando',
  a_tempo: 'A tempo',
  lparen: 'Left parenthesis',
  rparen: 'Right parenthesis',
  gzPick: 'Zhai',
  gzSlide: 'Connected slide',
  ehSlide: 'Connected slide',
  ppBend: 'Push / pull / press',
  djRoll: 'Roll',
  djMute: 'Muted strike',
  hpMute: 'Mute',
  hpHarmonic: 'Harmonic',
}
function list(prefix, values) {
  values.split('|').forEach((s, i) => {
    if (s) terms[prefix + (i + 1)] = s
  })
}
list(
  'dy',
  'Pianississimo (ppp)|Pianissimo (pp)|Piano (p)|Mezzo piano (mp)|Mezzo forte (mf)|Forte (f)|Fortissimo (ff)|Fortississimo (fff)|Sforzando|Forte piano|Crescendo|Diminuendo|Crescendo|Diminuendo',
)
list('pn', 'Finger 1|Finger 2|Finger 3|Finger 4|Finger 5|Sustain pedal down|Release sustain pedal')
list(
  'gz',
  'Pi|Gou|Ti|Mo|Tiao|Da|Lift|Double tuo|Double pi|Double gou|Double mo|Large pinch|Small pinch|Double tuo pinch|Continue||Finger tremolo|Three-finger roll|Four-finger roll|Arpeggio|Reverse arpeggio|Sweep|Harmonic|String vibrato|Trill|Slide up|Slide down|Tuo|Glissando up|Glissando down|Pre-beat flourish|Hua zhi',
)
list(
  'eh',
  'Pull bow|Push bow|Detached bow||Bow tremolo|Finger 1|Finger 2|Finger 3|Finger 4|Natural harmonic|Artificial harmonic|Pizzicato|Slide up|Slide down|Wide slide up|Wide slide down|Down and back|Up and back|Open string|Inner string|Outer string|Pause||Pluck|Ricochet',
)
list(
  'pp',
  'String 1 (zi)|String 2 (zhong)|String 3 (lao)|String 4 (chan)|Open string 1|Open string 2|Open string 3|Open string 4|Xiang frets|Upper position|Middle position|Lower position|Lowest position|Finger 1|Finger 2|Finger 3|Finger 4|Thumb|Tan|Double tan|Short sao|Sao|Mo (index)|Gua|Tiao|Double tiao|Short fu|Fu|Gou|Lin|Ti|Mo (middle)|Tremolo|Fen|Zhi|Kou|Double kou|Reverse fen|Gun|Tan-ti pair|Double mo|Triple fen|Triple zhi|Triple kou|Fen pair|Wide sao|Wide fu|Finger roll|Half roll|Three-finger roll|Artificial harmonic',
)
list(
  'zhd',
  'Tu tonguing|Ku tonguing|Die ornament|Da ornament|Inhale|Slide up|Slide down|Ascending run|Descending run|Duo ornament|Flutter tongue|Harmonic|Long trill|Breath vibrato',
)
list(
  'gt',
  'Slide||||Palm mute|Upstroke|Downstroke|Natural harmonic|Artificial harmonic||Full bend|Half bend|Full pre-bend|Half pre-bend|Full release|Half release|Chop|Mute|Hammer-on|Pull-off||Arpeggio|Slide in|Slide out|Slap|Vibrato|Dead note|Staccato|Tap|Rasgueado|Muted hit|Upper body tap|Lower body tap',
)
list('uk', 'Upstroke|Downstroke|Chop|Staccato|Hammer-on|Pull-off|Slide|Vibrato|Natural harmonic')
list(
  'bs',
  'Slide|Hammer-on|Pull-off|Slap|Palm mute|Staccato|Vibrato|Natural harmonic|Slide in|Slide out|Upstroke|Downstroke',
)
list(
  'dr',
  'Ghost note|Single slash roll|Double slash roll|Triple slash roll|Buzz roll|Cymbal choke|Let ring|Open hi-hat|Closed hi-hat|Rimshot|Cross-stick|Right hand|Left hand|Flam|Drag',
)
