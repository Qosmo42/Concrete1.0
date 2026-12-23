// English / Japanese UI. English strings are the keys; anything not listed stays as is.
const JA = {
  // header, loader
  'Jacks Point · Queenstown': 'クイーンズタウン・ジャックスポイント',
  'Jacks Point, Queenstown · Lot 184 DP 505055': 'クイーンズタウン・ジャックスポイント · Lot 184 DP 505055',
  'Loading site data…': '敷地データを読み込み中…',
  'Building the house from the approved plans…': '設計図から家を組み立て中…',
  'Loading mountains and imagery…': '山と航空写真を読み込み中…',
  // views
  'Overview': '全体', 'Street': '道路側', 'Garden': '庭', 'Living': 'リビング', 'Kitchen': 'キッチン', 'Dining': 'ダイニング',
  'Master': '主寝室', 'Bathroom': 'バスルーム', 'Ensuite': '主寝室バス', 'Bedroom 2': '寝室2', 'Bedroom 3': '寝室3', 'View': '眺望',
  // bottom bar
  'Summer': '夏', 'Autumn': '秋', 'Winter': '冬', 'Spring': '春', 'Walk': '歩く', 'Photo': '写真', 'Sun': '日照',
  'Blinds': 'ブラインド', 'Blinds down': 'ブラインドを下ろす', 'Blinds up': 'ブラインドを上げる',
  'Play the day': '1日を再生', 'Walk through the house': '家の中を歩く', 'Photo-quality render of the current view': '今の視点を写真品質でレンダリング',
  'Sunlight and settings': '日照と設定', 'Show or hide the time of day and season': '時刻と季節の表示を切り替え', 'Time of day': '時刻',
  'Lower or raise the blackout blinds': '遮光ブラインドの上げ下げ',
  // camera pad, touch
  'Level': '水平', 'Up': '上', 'Down': '下', '▲ Up': '▲ 上', '▼ Down': '▼ 下',
  'WASD move · drag to look · Q/E down/up · Shift faster': 'WASDで移動 · ドラッグで見回す · Q/Eで上下 · Shiftで速く',
  'Left thumb: move · Right thumb: look': '左手で移動 · 右手で見回す',
  'Lens (full-frame equivalent)': 'レンズ（35mm判換算）', 'Level the camera so verticals stay straight': 'カメラを水平にして縦線をまっすぐに',
  'Copy this camera angle': 'このアングルをコピー', 'Back to orbit view': '全体表示に戻る',
  // info panel
  'Sunlight': '日照', 'Settings': '設定', 'Close': '閉じる', 'Date': '日付', 'Today': '今日', 'Playback speed': '再生速度',
  'Sun now': '現在の太陽', 'Altitude': '高度', 'Bearing': '方位', 'Status': '状態',
  'Sun over the mountains': '山の上に日が出る', 'Sun behind the ridges': '山の陰に入る', 'Direct sun today': '今日の直射日光', 'Moon': '月',
  'for this date': 'この日', 'Space': '部屋', 'Sun in room': '室内の日照', 'Avg on floor': '床の平均日照', 'Across the year': '年間',
  'Sun above the mountains': '山の上の太陽',
  'Clear sky every day. Mountains from the LINZ 8 m elevation model; house from the approved plans (BC190499). Doors inside are open; glass lets all direct sun through.':
    '毎日快晴と仮定。山はLINZの8m標高モデル、家は承認済み設計図（BC190499）より。室内ドアは開放、ガラスは直射日光をすべて通すものとして計算。',
  'Neighbouring houses (approx.)': '近隣の家（概略）', 'Terrain and satellite imagery': '地形と航空写真', 'Mountain names': '山の名前',
  'Room names': '部屋名', 'Feature markers': '設備マーカー', 'Sun path for the day': 'その日の太陽の軌道', 'Constellation lines': '星座線',
  'House lights after dark': '夜の室内照明', 'Exposure': '明るさ', 'Quality': '画質', 'Automatic': '自動', 'Fast (tablets and phones)': '軽量（タブレット・スマホ）', 'High': '高画質',
  'Night': '夜', 'Twilight': '薄明', 'Behind the mountains': '山の陰', 'Direct sun': '直射日光', 'up': '出ている', 'set': '沈んでいる', 'lit': '照', 'flat horizon': '平地の場合',
  'Photoreal · stop moving to render': '写真モード · 止まるとレンダリング開始', 'Photoreal · preparing the scene…': '写真モード · 準備中…', 'Photoreal': '写真モード', 'samples': 'サンプル',
  // room cards
  '38 Shepherd Road, Jacks Point': '38 Shepherd Road（ジャックスポイント）',
  'Three-bedroom home in Jacks Point, Queenstown, with views to the Remarkables. Choose a room above, press Walk to move around, or change the time of day and season below.':
    'クイーンズタウン・ジャックスポイントにある3ベッドルームの家。リマーカブルズ山脈を望みます。上の部屋ボタンで移動、「歩く」で自由に散策、下で時刻と季節を変えられます。',
  'Back garden': '裏庭', 'Sunny back garden facing north-northeast: artificial turf, a timber deck off the living room and master bedroom, and a gravel courtyard with built-in sleeper seating.':
    '北北東向きの日当たりの良い裏庭。人工芝、リビングと主寝室から続くウッドデッキ、枕木ベンチ付きの砂利の中庭があります。',
  'Street view': '道路側', 'Double garage, cedar and black corrugate street front, and a covered entry.': 'ダブルガレージ、シダーと黒の外壁、屋根付きの玄関。',
  'Open-plan living with polished concrete floors, underfloor heating and a 5.5 m double slider onto the deck.': '磨きコンクリートの床と床暖房のオープンなリビング。幅5.5mの引き戸からデッキへ。',
  'Rustic timber dining table with two benches, beside the sliders to the deck.': 'デッキへの引き戸のそば、ベンチ2脚付きの無垢材ダイニングテーブル。',
  'Matte black kitchen with black stone benchtops and a long island.': 'マットブラックのキッチン。黒い石の天板と長いアイランド。',
  'Master bedroom': '主寝室', 'King bed, walk-in robe and ensuite, with sliders on two sides to the deck.': 'キングベッド、ウォークインクローゼット、専用バス付き。2面の引き戸からデッキへ。',
  'Black hexagon tiles floor to ceiling, a walk-in shower, floating oak vanity and round LED mirror.': '床から天井まで黒い六角タイル。ウォークインシャワー、オークの洗面台、丸いLEDミラー。',
  'Walk-in robe': 'ウォークインクローゼット', 'Hanging and shelving off the master bedroom.': '主寝室に続くハンガーと棚の収納。',
  'Terrazzo bathroom with a freestanding bath under a mountain-view window, a walk-in shower and a floating oak vanity.': 'テラゾーのバスルーム。山が見える窓の下に置き型バスタブ、ウォークインシャワー、オークの洗面台。',
  'Queen bed under a high window framing the Remarkables, with an open plywood wardrobe.': 'リマーカブルズが見える高窓の下にクイーンベッド。合板のオープンワードローブ付き。',
  'Two single beds, a high window over the beds and three tall windows to the garden.': 'シングルベッド2台。ベッドの上に高窓、庭側に縦長の窓が3つ。',
  'Hall': '廊下', 'Hall to the bedrooms, bathroom and laundry.': '寝室、バスルーム、ランドリーへの廊下。', 'Laundry': 'ランドリー', 'Laundry with tub.': 'シンク付きのランドリー。',
  'Garage': 'ガレージ', 'Double garage with internal access.': '家の中から直接入れるダブルガレージ。',
  'The view': '眺望', 'The Remarkables rise 4.6 km to the east, with Cecil Peak and Walter Peak across the lake to the southwest.': '東4.6kmにリマーカブルズ山脈、南西には湖越しにセシル・ピークとウォルター・ピーク。',
  // fittings
  'Fisher & Paykel French door fridge with ice and water': 'フィッシャー&パイケルのフレンチドア冷蔵庫（製氷・給水付き）',
  'Undermount stainless sink with black gooseneck mixer': 'アンダーマウントのステンレスシンクと黒いグースネック水栓',
  'Built-in oven and microwave': 'ビルトインオーブンと電子レンジ', 'Gas wok burner and induction hob in the island': 'アイランドにガスの中華バーナーとIHコンロ',
  'Flush ceiling rangehood': '天井埋め込み型レンジフード', 'Amber brick mosaic splashback with LED lighting': 'LED照明付きの琥珀色モザイクタイル',
  'Two leather bar stools at the island': 'アイランドに革のバースツール2脚', 'Timber dining table with two benches': 'ベンチ2脚付きの木製ダイニングテーブル',
  'Cream modular L-shaped sofa': 'クリーム色のL字型ソファ', 'Black marble coffee table': '黒大理石のコーヒーテーブル', 'Wall-mounted TV': '壁掛けテレビ',
  'Freestanding bath under the window': '窓の下の置き型バスタブ', 'Walk-in tiled shower with rain head': 'レインシャワー付きタイル張りウォークインシャワー',
  'Floating oak vanity with round LED mirror': '丸いLEDミラー付きのオーク洗面台', 'Toilet': 'トイレ', 'King bed with upholstered headboard': '布張りヘッドボードのキングベッド',
  'Queen bed in light timber': '明るい木のクイーンベッド', 'Open plywood wardrobe with drawers': '引き出し付き合板オープンワードローブ', 'Two single beds': 'シングルベッド2台', 'Laundry tub': 'ランドリーシンク',
  // sun table rooms
  'Bedroom 1': '主寝室', 'Bed 2': '寝室2', 'Bed 3': '寝室3', 'Deck': 'デッキ', 'Lawn': '芝生', 'Courtyard': '中庭',
  'Sunhours': '日照時間', 'Across the year ·': '年間 ·',
};
export let LANG = (() => { try { return localStorage.getItem('lang') || (navigator.language || '').startsWith('ja') && 'ja' || 'en'; } catch { return 'en'; } })();
export const tr = s => (LANG === 'ja' && JA[s]) || s;
const orig = new WeakMap();
function walk(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (n.parentElement && n.parentElement.closest('script,style,[data-noi18n]')) continue;
    if (!orig.has(n)) { const k = n.nodeValue.trim(); if (!k || !(k in JA)) continue; orig.set(n, n.nodeValue); }
    const o = orig.get(n), k = o.trim(); n.nodeValue = o.replace(k, tr(k));
  }
  for (const el of root.querySelectorAll('[title],[aria-label]')) for (const a of ['title', 'aria-label']) {
    if (!el.hasAttribute(a)) continue; const key = 'i18n-' + a;
    if (!el.dataset[key.replace(/-(.)/g, (_, c) => c.toUpperCase())]) { const v = el.getAttribute(a); if (!(v in JA)) continue; el.dataset[key.replace(/-(.)/g, (_, c) => c.toUpperCase())] = v; }
    el.setAttribute(a, tr(el.dataset[key.replace(/-(.)/g, (_, c) => c.toUpperCase())]));
  }
}
const listeners = [];
export function onLang(f) { listeners.push(f); }
export function applyLang() { document.documentElement.lang = LANG; document.body.classList.toggle('ja', LANG === 'ja'); walk(document.body); listeners.forEach(f => f(LANG)); }
export function setLang(l) { LANG = l; try { localStorage.setItem('lang', l); } catch {} applyLang(); }
