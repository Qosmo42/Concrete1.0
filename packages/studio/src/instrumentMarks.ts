// Stroke geometry in the shared 24-unit icon grid. Keep the accessible names
// in the catalog independent from the printed notation and the selected font.
const circle = 'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0'
const diamond = 'M12 4 20 12 12 20 4 12Z'
const star = 'M4 12H20M8 5l8 14M16 5 8 19'
const trem = 'M3 15 9 7M8 17 14 9M13 19 19 11'
const wave = 'M3 14q2-7 5-2t5 0t5 0l3 1'
const roll = 'M12 2q-4 2 0 5t0 5t0 5t0 5'
const up = 'M5 19 19 5M13 5h6v6'
const down = 'M5 5 19 19M13 19h6v-6'
const upward = 'M5 18 10 7 15 18'
const downward = 'M5 7 10 18 15 7'
const pick = 'M5 5 19 19'
const flick = 'M5 19 19 5'
const first = 'M4 12H20'
const second = 'M8 4V20M16 4V20'
const third = 'M4 8H20M4 16H20'
const fourth = 'M5 5 19 19M19 5 5 19'
const brackets = 'M5 4Q-1 12 5 20M19 4Q25 12 19 20'
const left = 'M6 4Q19 12 6 20'
const right = 'M18 4Q5 12 18 20'
const fan = 'M4 14 9 9M9 19l5-5M14 10l5-5M14 5l5 5'
const cross = 'M4 12H20M12 4V20'
export const instrumentPaths: Record<string, string> = {
  tremolo: 'M5 9 19 5M5 14 19 10M5 19 19 15',
  djRoll: 'M5 9 19 5M5 14 19 10M5 19 19 15',
  arpeggio: roll,
  gz28:'M5 5V18H20', gz1:'M4 6H19V19', gz2:'M4 15Q12 2 20 15',
  gz3:'M4 9Q12 22 20 9', gz4:pick, gz5:flick, gz6:upward,
  gz7:'M5 5 12 18 18 5 12 18 8 19',
  gz8:'M4 6V20H18M8 3V16H21', gz9:'M3 8H16V21M6 4H20V18',
  gz10:'M4 13Q12 0 20 13M4 18Q12 5 20 18', gz11:'M3 6 16 19M8 5 21 18',
  gz12:'M4 5V19H21M6 14Q12 3 19 14', gz13:'M5 4V19H20M9 5 20 16',
  gz14:'M3 6V20H17M7 3V16H21M9 12Q15 2 21 12',
  gz17:trem, gz18:'M4 12H9M15 12H20M12 4V9', gz19:'M4 12H9M15 12H20M12 4V9M12 15V20',
  gz20:roll, gz21:roll+'M8 17l4 5 4-5', gz22:'M5 5 19 19M10 4 4 10M16 10 10 16M21 15 15 21',
  gz23:circle, gz24:'M4 13Q8 9 12 13T20 13', gz25:wave,
  gz26:up, gz27:down, gz29:'M6 21 9 14H7L12 10H10L17 3', gz30:'M6 3 9 10H7L12 14H10L17 21',
  gz31:star, gz32:star,
  eh1:'M5 19V6H19V19M5 8H19', eh2:'M5 5 12 19 19 5', eh3:'M6 7H18L12 19ZM8 9H16L12 16ZM10 11H14L12 14Z',
  eh5:trem, eh10:circle, eh11:diamond, eh12:cross, eh13:up, eh14:down,
  eh15:'M3 20 9 14H7L14 9H12L20 4M14 4H20V10', eh16:'M3 4 9 10H7L14 15H12L20 20M14 20H20V14',
  eh17:'M4 7Q11 21 20 7M14 7H20V13', eh18:'M4 17Q11 3 20 17M14 17H20V11',
  pp1:first, pp2:second, pp3:third, pp4:fourth,
  pp5:brackets+'M7 12H17', pp6:brackets+'M10 7V17M14 7V17',
  pp7:brackets+'M7 10H17M7 14H17', pp8:brackets+'M7 7 17 17M7 17 17 7',
  pp18:circle+'M12 2V5', pp19:pick, pp20:'M3 6 16 19M8 5 21 18',
  pp21:'M5 5 19 19M8 14 14 8', pp22:'M5 5 19 19M6 11 11 6M12 17 17 12',
  pp23:left, pp29:right, pp25:flick, pp26:'M3 18 16 5M8 19 21 6',
  pp27:'M5 19 19 5M8 10 14 16', pp28:'M5 19 19 5M6 13 11 18M12 7 17 12',
  pp24:roll+'M8 7l4-5 4 5', pp30:roll+'M8 17l4 5 4-5',
  pp31:'M16 4 7 12 16 20', pp32:'M8 4 17 12 8 20', pp33:'M5 4V19H19M6 17 18 5',
  pp34:upward, pp35:downward, pp36:circle, pp37:circle+'M11 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
  pp38:'M4 18 11 6 19 18M11 6V19', pp39:'M3 17 9 7M8 17 14 7M13 17 19 7',
  pp40:'M5 5 19 19M19 5 12 12', pp41:'M12 4 4 12 12 20M19 4 11 12 19 20',
  pp42:upward+'M10 7V20', pp43:downward+'M10 18V5', pp44:circle+'M12 5V19',
  pp45:upward+'M9 18 14 7 19 18', pp46:fan+'M4 4 20 20', pp47:fan+'M4 20 20 4',
  pp48:star, pp49:'M12 3V9M12 15V21M3 12H9M15 12H21', pp50:'M12 4V10M4 18 10 14M20 18 14 14',
  pp51:diamond,
  zhd6:up, zhd7:down, zhd8:'M5 20 9 16H7L13 11H11L18 4', zhd9:'M5 4 9 8H7L13 13H11L18 20',
  zhd10:'M4 5H18V18M12 12 18 18 22 12', zhd11:star, zhd12:circle, zhd14:wave,
}
