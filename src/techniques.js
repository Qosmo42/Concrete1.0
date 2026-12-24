// pattern: указательный, средний, безымянный, мизинец (1 = поднят)
export const TECHNIQUES = [
  { id:'rasengan', ninja:'Наруто', name:'Расенган', sign:'🖐 открытая ладонь', pattern:'1111', color:'#35b8ff', fx:'spiral', sound:[220,880,'sawtooth'] },
  { id:'clones', ninja:'Наруто', name:'Теневое клонирование', sign:'✌️✌️ крест из пальцев двух рук', pattern:'1100', color:'#ff9a2e', fx:'clones', sound:[600,150,'square'] },
  { id:'chidori', ninja:'Какаши', name:'Чидори', sign:'☝️ указательный', pattern:'1000', color:'#b9a6ff', fx:'lightning', sound:[1800,300,'sawtooth'] },
  { id:'water', ninja:'Какаши', name:'Водяной дракон', sign:'🤘 указательный и мизинец', pattern:'1001', color:'#2f7bff', fx:'water', sound:[120,420,'sine'] },
  { id:'wood', ninja:'Хаширама', name:'Стихия дерева', sign:'🙏 две ладони вместе или три пальца', pattern:'1110', color:'#4fd17a', fx:'wood', sound:[90,180,'triangle'] },
  { id:'punch', ninja:'Цунаде', name:'Сокрушительный удар', sign:'✊ кулак', pattern:'0000', color:'#ff4d6d', fx:'shock', sound:[180,30,'square'] },
  { id:'heal', ninja:'Цунаде', name:'Бьякуго', sign:'мизинец вверх', pattern:'0001', color:'#ff8fd8', fx:'heal', sound:[440,1320,'sine'] },
]

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

function single(hand) {
  const p = [8, 12, 16, 20]
    .map(tip => (dist(hand[tip], hand[0]) > dist(hand[tip - 2], hand[0]) * 1.15 ? '1' : '0'))
    .join('')
  return TECHNIQUES.find(t => t.pattern === p)
}

export function detect(hands) {
  if (hands.length === 2) {
    const [a, b] = hands, x = single(a), y = single(b)
    const near = Math.hypot(a[9].x - b[9].x, a[9].y - b[9].y) < 0.3
    const by = id => TECHNIQUES.find(t => t.id === id)
    if (x?.id === 'clones' && y?.id === 'clones') return by('clones')
    if (near && x?.id === 'rasengan' && y?.id === 'rasengan') return by('wood')
  }
  return hands[0] && single(hands[0])
}
