// 挑战中心的英文：段位名、14 类挑战的短名/全名、七色、以及每张卡片的 summary/content。
// 档位名（如「累计专注 VIII」）不进词条，由 i18n.js 的规则拿挑战名 + 罗马数字拼出来，
// 避免每加一档就要补一条。
export const CHALLENGE_EN = {
  ranks: {
    '专注菜鸟': 'Focus Rookie',
    '专注小白': 'Focus Novice',
    '专注新人': 'Focus Newbie',
    '专注能手': 'Focus Adept',
    '专注管家': 'Focus Keeper',
    '专注老手': 'Focus Veteran',
    '专注专家': 'Focus Expert',
    '专注冠军': 'Focus Champion',
    '专注之王': 'Focus King',
  },
  colors: {
    '红色': 'Red',
    '橙色': 'Orange',
    '黄色': 'Yellow',
    '绿色': 'Green',
    '青色': 'Cyan',
    '蓝色': 'Blue',
    '紫色': 'Violet',
  },
  // 档位名里会出现的基名（挑战名 + 「月专注」这种只用于档位的名字）
  names: {
    '段位赛': 'Ranked Season',
    '段位': 'Ranks',
    '集齐七色花瓣': 'Seven Petals',
    '七色花瓣': 'Petals',
    '图鉴收集家': 'Catalog Collector',
    '图鉴': 'Catalog',
    '收集四色橡树': 'Collect Four Oaks',
    '四色橡树': 'Four Oaks',
    '夜猫子学习': 'Night Owl Study',
    '夜猫子': 'Night Owl',
    '钱多多': 'Lucky Money',
    '累计专注': 'Total Focus',
    '早起之鸟': 'Early Bird',
    '万圣节': 'Halloween',
    '地球日': 'Earth Day',
    '中秋节': 'Mid-Autumn',
    '圣诞节': 'Christmas',
    '月专注，月幸运': 'Monthly Focus, Monthly Luck',
    '月专注': 'Monthly Focus',
    '月幸运': 'Monthly Luck',
    '朝朝暮暮 周而复始': 'Day After Day, Round and Round',
    '朝朝暮暮': 'Day By Day',
  },
  content: {
    rank: {
      summary: 'Rank up by the focus minutes you accumulate in the season. Each new season drops you 5 ranks, never below rank 0. Past VIII, every further 9 hours of focus earns 1 more daily gift, with no cap.',
      content: 'Only valid focus minutes inside the current season count. Once you pass a threshold, claim that tier reward in the Challenge Center. When a new season starts, every player drops 5 rank levels from last season final rank, floor rank 0; rank 0 and new players do not inherit. For example, VIII last season becomes III this season, and V becomes 0. An inherited rank counts as already reached, so its reward can be claimed and you keep climbing from there. After reaching VIII, every further 9 hours of focus this season grants 1 extra daily gift; it does not use up your daily gift allowance and has no cap.',
    },
    'seven-petals': {
      summary: 'Finish one colour goal each week and collect all seven petals over 7 weeks in a row.',
      content: 'The goal refreshes every Monday starting from the week you begin: red 7 h, orange 10.5 h, yellow 14 h, green 17.5 h, cyan 21 h, blue 24.5 h, violet 28 h. If you miss a colour, the same colour carries over to the next week to retry; finished colours are kept and you never go back to the first one. Finish all seven in a row to claim the Rainbow Flower.',
    },
    catalog: {
      summary: 'Collect plants in the catalog and reach 50 / 100 / 150 species.',
      content: 'Counted by unlocked species, so several plants of one species count as one. At 50 / 100 / 150 species, claim the Dada Statue, Forest Pixie and Green Orb in the Challenge Center. The Purple Oak is not here; it comes from Collect Four Oaks.',
    },
    'four-oaks': {
      summary: 'Collect the pink, green, yellow and blue oaks to unlock the Purple Oak. No time limit.',
      content: 'Grow the Spring Pink Oak, Summer Oak, Autumn Yellow Oak and Winter Blue Oak once each; this is judged from the species unlocked in the catalog. There is no time limit, and you claim the Purple Oak in the Challenge Center on the day the set is complete. The four oaks themselves still come from their own seasonal seed odds.',
    },
    'night-owl': {
      summary: 'Every July and August, focus time between 18:00 and 05:00 the next morning counts, in three tiers of 60 / 120 / 180 hours.',
      content: 'Only focus between 1 July and 31 August counts: a session that starts inside 18:00 to 05:00, or ends inside that window, counts in full rather than being cut by the minutes that fall inside it. The three tiers are 60 / 120 / 180 hours, paying out the Water Pixie, Ghost Tree and Water Pearl in order.',
    },
    money: {
      summary: 'Focus time accumulated in January and February each year, top tier 8888 minutes.',
      content: 'Only focus minutes from 1 January to 28 February (29 in a leap year) count, and they need not be consecutive. At 3888 / 5888 / 8888 minutes, claim the Gold Ingot Pot, Chinese Bamboo and Money Tree in order.',
    },
    cumulative: {
      summary: 'Days with at least one focus record, with every 31 days counted as one month.',
      content: 'A day with one focus record counts as a day, and they need not be consecutive. Every 31 days counts as one month. At 155 / 186 / 217 / 248 / 279 / 310 / 341 / 372 days, claim the cake trees for May through December in order.',
    },
    'early-bird': {
      summary: 'Every April and May, focus time between 05:00 and 12:00 counts, in three tiers of 60 / 90 / 150 hours.',
      content: 'Only focus between 1 April and 31 May counts: a session that starts inside 05:00 to 12:00, or ends inside that window, counts in full. The three tiers are 60 / 90 / 150 hours, paying out the Wish Flower, Starry Tree and Golden Wings in order.',
    },
    halloween: {
      summary: 'Accumulate 21 hours of focus between 21 October and 3 November.',
      content: 'Reach 21 hours inside the event window (21 October to 3 November, two weeks) to claim the Ghost Mushroom. Unfinished progress is not kept once the window closes, and the event restarts next year.',
    },
    'earth-day': {
      summary: 'Accumulate 17.5 / 31.5 hours between 11 and 24 April.',
      content: 'Inside the Earth Day window (11 to 24 April, two weeks), 17.5 hours of focus earns the Earth Day Tree and 31.5 hours also earns the Planet Guardian; both tiers count valid focus minutes inside the window.',
    },
    'mid-autumn': {
      summary: 'Accumulate 15 / 30 hours of focus between 14 and 27 September.',
      content: 'Inside the Mid-Autumn window (14 to 27 September, two weeks), 15 hours earns the Mooncake Tree and 30 hours also earns the Cloud Moon Tree. Progress not reached when the window closes does not carry over to next year.',
    },
    christmas: {
      summary: 'Accumulate 12 / 20 / 30 hours of focus between 15 and 28 December.',
      content: 'Inside the Christmas window (15 to 28 December, two weeks), 12 / 20 / 30 hours pay out the Winter Spice, Chocolate Snowland and Frost Wish Tree in order. The card is greyed out while the window is closed and only starts counting once it opens.',
    },
    'monthly-lucky': {
      summary: 'Complete 90 / 180 focus sessions in October and November for a monthly lucky draw.',
      content: 'Only sessions finished between 1 October and 30 November count, by number of sessions rather than minutes. 90 sessions earns the Lantern Flower and 180 also earns the Gingerbread Park.',
    },
    streak: {
      summary: 'Your best streak of consecutive focus days, six tiers, up to six months in a row (186 days).',
      content: 'A day with at least one focus record counts toward the streak. After a missed day the count restarts at 1, but your personal best is kept. At 31 / 62 / 93 / 124 / 155 / 186 days, claim 5 gifts, the Candy Tree, 8 gifts, the Cuckoo Clock, 12 gifts and Lumine in order.',
    },
  },
};
