// 心愿只记一个目录编号，不预扣柳币，不改变已有价格、解锁条件或结算。跨端共用白名单。
export const PLANS = Object.freeze({
  nightvan: 'vehicle',
  flowertruck: 'vehicle',
  yepcamp: 'vehicle',
  supercub: 'vehicle',
  miniev: 'vehicle',
  ae86: 'vehicle',
  furn_beanbag: 'furniture',
  furn_photo_wall: 'furniture',
  furn_coffee_bar: 'furniture',
  pet_orange_cat: 'pet',
  pet_corgi: 'pet',
  pet_shiba: 'pet',
  pet_luosi_sprite: 'pet',
  efoil_board: 'boat',
  jet_ski: 'boat',
  yaobu_huafang: 'boat',
  party_yacht: 'boat',
  qingyun_studio: 'house',
  yaobu_duplex: 'house',
  diwang_72f: 'house',
  fengqing_yacht_cabin: 'house',
});
export function readPlan(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PLANS, id) ? id : '';
}
