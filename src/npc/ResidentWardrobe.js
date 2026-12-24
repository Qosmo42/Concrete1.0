// 人名绑定造型，增删其他居民的路线不会让整条街的人跟着换衣服。
// 各组前三套复用同职业的行人原型。容易同框的搭档再添少量可复用的发型和配色。
const wardrobe = {
  luosifen_boss: ['stall-2 gb-cart-0 jh-street', 'stall-0 bay-rice hill-tea', 'gb-cart-2', 'stall-3', 'gb-cart-3'],
  delivery_rider: [
    'wx-buyer fq-run-return bay-queue gb-shop-1-3 yf-rice',
    'fq-evening-run park-hands-4 sq-commute',
    'gb-shop-0-0 sg-breakfast',
  ],
  taxi_rider: [
    'bay-late gb-shop-0-3 yao-tourist hill-wait jh-rush ld-gate sq-east',
    'fq-record sg-tea yf-turn',
    'park-hands-3 gb-shop-1-2 jh-cycle',
  ],
  trendy_student: [
    'snack-3 wx-friend wx-pose fq-date-0 bay-run park-wait gb-listen-2 gb-shop-1-0 yao-applause hill-date jh-call ld-photo sq-group sq-run',
    'wx-fan arcade-10 fq-run fq-jogger park-recital gb-order-0 hill-glass jh-ride ld-cross sq-lane clock-wait yf-record',
    'wx-wait arcade-4 fq-jazz-fan park-hands-2 gb-order-2 yao-search hill-view jh-alley ld-waiting sq-east-wait',
    'snack-1 arcade-7 fq-sweet park-photo gb-shop-0-1 jh-right ld-reading',
    'wx-couple-a arcade-1 fq-sunlight ld-study-1 sg-friend',
    'gb-listen-1 ld-study-3 sg-counter yf-ice',
  ],
  riverside_elder: [
    'fq-walk fq-fisher bay-chess-0 park-hands-0 yao-paper hill-city jh-clearing ld-morning sq-guide sq-shade',
    'fq-exercise park-evening-2 yao-tour hill-stroll jh-pair sq-reading sq-view sg-jeans',
    'fq-elevator bay-chess-1 park-welcome ld-shelves yf-reading',
    'fq-encore bay-watch park-past clock-stroll yf-photo',
  ],
  yaobu_hanfu: ['yao-together', 'yao-silk', 'yao-dusk', 'yao-film'],
  night_foodie: [
    'snack-0 fq-skip park-evening-1 gb-order-1 jh-walk ld-music sq-after sq-port',
    'arcade-3 arcade-9 fq-tea gb-listen-0 gb-eat-2--1 hill-friends jh-coffee',
    'snack-2 arcade-6 gb-eat-0--1 clock-date sg-noodle yf-songs',
    'wx-couple-b arcade-0 gb-order-3',
  ],
  creative_local: [
    'arcade-2 fq-date-1 park-verses yao-rounds hill-pair jh-snap ld-venue ld-study-0 sq-coach',
    'wx-windows arcade-8 fq-snap bay-west park-lights gb-shop-0-2 hill-rail jh-shopper ld-host ld-study-2 sq-host sg-flowers yf-gift',
    'arcade-5 gb-eat-2-1 hill-top ld-couple sq-friends yf-dye',
    'wx-music',
    'fq-jazz',
    'gb-music',
    'wx-photo arcade-11 fq-film park-hands-1 gb-eat-0-1 yao-drawing hill-photo ld-desk sq-photographer clock-lens',
    'wx-film fq-photographer bay-book park-dawn gb-shop-1-1 ld-lane ld-river sg-portrait',
    'stall-1 park-evening-0 gb-cart-1 jh-shop ld-music-day',
  ],
};
const extra = {
  luosifen_boss: [
    [1, { hairStyle: 'bun', hair: 0x504446, accessory: 'round_glasses', hoodie: 0xe6a387 }],
    [2, { hairStyle: 'cap_back', hoodie: 0x82ad94 }],
  ],
  riverside_elder: [
    [0, { accessory: 'none', hair: 0x635e57, topStyle: 'cardigan', vest: 0x923c31, vestTrim: 0xe9b273 }],
  ],
  trendy_student: [
    [2, { hairStyle: 'ponytail', vest: 0x72abcb, vestTrim: 0xffeca6, hoodie: 0xf4fdff }],
    [0, { hairStyle: 'long_beret', accessory: 'none', vest: 0x984f68, hair: 0x673f3c }],
    [1, { hairStyle: 'beanie', accessory: 'none', vest: 0x975344, hoodie: 0xfaf5db }],
  ],
  night_foodie: [[2, { hairStyle: 'short_spiky', hoodie: 0x5b917a, hoodieTrim: 0xe5dca6 }]],
  yaobu_hanfu: [[0, { hairStyle: 'ponytail', vest: 0xd67c67, vestTrim: 0xffd695, accessory: 'none' }]],
  creative_local: [
    [0, { showBag: false, vest: 0x944432, vestTrim: 0xe3b36a }],
    [1, { showBag: false, accessory: 'none', hairStyle: 'long_beret', vest: 0x247971 }],
    [2, { showBag: false, hairStyle: 'bucket_hat', hoodie: 0xffbd52, hoodieTrim: 0x9b4031, accessory: 'none' }],
    [1, { hairStyle: 'ponytail', accessory: 'none', topStyle: 'varsity', vest: 0x697aae, vestTrim: 0xffeac3 }],
    [1, { hairStyle: 'twintail', accessory: 'none', topStyle: 'clean_tee', hoodie: 0x75b597 }],
    [1, { showBag: false, hairStyle: 'double_bun', accessory: 'none', vest: 0x9b3926, hoodie: 0xffefd1 }],
  ],
};
const choices = new Map();
for (const [role, groups] of Object.entries(wardrobe)) {
  groups.forEach((group, i) => {
    for (const id of group.split(' ')) choices.set(id, { role, i });
  });
}

export function residentWardrobe(route, looks) {
  const chosen = choices.get(route.id);
  const choice = chosen?.role === route.role ? chosen.i : route.seed % looks.length;
  const [base, variant] = extra[route.role]?.[choice - 3] || [choice];
  let look = looks[base];
  if (variant || route.hand) {
    look = { ...look, ...variant };
    if (route.hand) look.handheldId = route.hand;
  }
  return { choice, look };
}
