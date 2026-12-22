import type { HkGym } from './hkData';

export type MtrLineId = 'twl' | 'ktl' | 'isl' | 'tkl' | 'eal' | 'tml' | 'tcl' | 'sil';

export interface MtrLine {
  id: MtrLineId;
  nameZh: string;
  nameEn: string;
  color: string;
}

export interface MtrStation {
  id: string;
  nameZh: string;
  nameEn: string;
  lat: number;
  lng: number;
  lines: MtrLineId[];
}

export const MTR_LINES: MtrLine[] = [
  { id: 'twl', nameZh: '荃灣線', nameEn: 'Tsuen Wan', color: '#E2231A' },
  { id: 'ktl', nameZh: '觀塘線', nameEn: 'Kwun Tong', color: '#00AB4E' },
  { id: 'isl', nameZh: '港島線', nameEn: 'Island', color: '#007DC5' },
  { id: 'tkl', nameZh: '將軍澳線', nameEn: 'Tseung Kwan O', color: '#7D499D' },
  { id: 'eal', nameZh: '東鐵線', nameEn: 'East Rail', color: '#53B7E8' },
  { id: 'tml', nameZh: '屯馬線', nameEn: 'Tuen Ma', color: '#9A3B26' },
  { id: 'tcl', nameZh: '東涌線', nameEn: 'Tung Chung', color: '#F7943E' },
  { id: 'sil', nameZh: '南港島線', nameEn: 'South Island', color: '#BAC429' },
];

export const HK_MTR_STATIONS: MtrStation[] = [
  // Island Line
  { id: 'ket', nameZh: '堅尼地城', nameEn: 'Kennedy Town', lat: 22.2812, lng: 114.1289, lines: ['isl'] },
  { id: 'hku', nameZh: '香港大學', nameEn: 'HKU', lat: 22.284, lng: 114.1355, lines: ['isl'] },
  { id: 'syp', nameZh: '西營盤', nameEn: 'Sai Ying Pun', lat: 22.2858, lng: 114.1426, lines: ['isl'] },
  { id: 'shw', nameZh: '上環', nameEn: 'Sheung Wan', lat: 22.2868, lng: 114.1518, lines: ['isl'] },
  { id: 'cen', nameZh: '中環', nameEn: 'Central', lat: 22.2819, lng: 114.1582, lines: ['isl', 'twl', 'tcl'] },
  { id: 'adm', nameZh: '金鐘', nameEn: 'Admiralty', lat: 22.279, lng: 114.1646, lines: ['isl', 'twl', 'eal', 'sil'] },
  { id: 'wac', nameZh: '灣仔', nameEn: 'Wan Chai', lat: 22.2775, lng: 114.1731, lines: ['isl'] },
  { id: 'cab', nameZh: '銅鑼灣', nameEn: 'Causeway Bay', lat: 22.2801, lng: 114.1846, lines: ['isl'] },
  { id: 'tih', nameZh: '天后', nameEn: 'Tin Hau', lat: 22.2827, lng: 114.1917, lines: ['isl'] },
  { id: 'foh', nameZh: '炮台山', nameEn: 'Fortress Hill', lat: 22.2882, lng: 114.1937, lines: ['isl'] },
  { id: 'nop', nameZh: '北角', nameEn: 'North Point', lat: 22.2909, lng: 114.2007, lines: ['isl', 'tkl'] },
  { id: 'qub', nameZh: '鰂魚涌', nameEn: 'Quarry Bay', lat: 22.2879, lng: 114.2096, lines: ['isl', 'tkl'] },
  { id: 'tak', nameZh: '太古', nameEn: 'Tai Koo', lat: 22.2846, lng: 114.2166, lines: ['isl'] },
  { id: 'swh', nameZh: '西灣河', nameEn: 'Sai Wan Ho', lat: 22.2818, lng: 114.222, lines: ['isl'] },
  { id: 'skw', nameZh: '筲箕灣', nameEn: 'Shau Kei Wan', lat: 22.2791, lng: 114.2291, lines: ['isl'] },
  { id: 'hfc', nameZh: '杏花邨', nameEn: 'Heng Fa Chuen', lat: 22.2768, lng: 114.2397, lines: ['isl'] },
  { id: 'chw', nameZh: '柴灣', nameEn: 'Chai Wan', lat: 22.2643, lng: 114.2371, lines: ['isl'] },

  // South Island Line
  { id: 'wch', nameZh: '黃竹坑', nameEn: 'Wong Chuk Hang', lat: 22.2481, lng: 114.1683, lines: ['sil'] },
  { id: 'let', nameZh: '利東', nameEn: 'Lei Tung', lat: 22.2423, lng: 114.1561, lines: ['sil'] },
  { id: 'soh', nameZh: '海怡半島', nameEn: 'South Horizons', lat: 22.2426, lng: 114.1492, lines: ['sil'] },

  // Tsuen Wan Line
  { id: 'tst', nameZh: '尖沙咀', nameEn: 'Tsim Sha Tsui', lat: 22.2975, lng: 114.1722, lines: ['twl', 'tml'] },
  { id: 'jor', nameZh: '佐敦', nameEn: 'Jordan', lat: 22.3049, lng: 114.1717, lines: ['twl'] },
  { id: 'ymt', nameZh: '油麻地', nameEn: 'Yau Ma Tei', lat: 22.313, lng: 114.1707, lines: ['twl', 'ktl'] },
  { id: 'mok', nameZh: '旺角', nameEn: 'Mong Kok', lat: 22.3193, lng: 114.1694, lines: ['twl', 'ktl'] },
  { id: 'pre', nameZh: '太子', nameEn: 'Prince Edward', lat: 22.3245, lng: 114.1683, lines: ['twl', 'ktl'] },
  { id: 'ssp', nameZh: '深水埗', nameEn: 'Sham Shui Po', lat: 22.3307, lng: 114.1622, lines: ['twl'] },
  { id: 'csw', nameZh: '長沙灣', nameEn: 'Cheung Sha Wan', lat: 22.3354, lng: 114.1564, lines: ['twl'] },
  { id: 'lck', nameZh: '荔枝角', nameEn: 'Lai Chi Kok', lat: 22.3373, lng: 114.1483, lines: ['twl'] },
  { id: 'mef', nameZh: '美孚', nameEn: 'Mei Foo', lat: 22.3381, lng: 114.1376, lines: ['twl', 'tml'] },
  { id: 'lak', nameZh: '荔景', nameEn: 'Lai King', lat: 22.3484, lng: 114.1261, lines: ['twl', 'tcl'] },
  { id: 'kwf', nameZh: '葵芳', nameEn: 'Kwai Fong', lat: 22.3569, lng: 114.1279, lines: ['twl'] },
  { id: 'kwh', nameZh: '葵興', nameEn: 'Kwai Hing', lat: 22.3632, lng: 114.1312, lines: ['twl'] },
  { id: 'twh', nameZh: '大窩口', nameEn: 'Tai Wo Hau', lat: 22.3708, lng: 114.1251, lines: ['twl'] },
  { id: 'tsw', nameZh: '荃灣', nameEn: 'Tsuen Wan', lat: 22.3736, lng: 114.1178, lines: ['twl'] },

  // Kwun Tong Line
  { id: 'wha', nameZh: '黃埔', nameEn: 'Whampoa', lat: 22.305, lng: 114.1897, lines: ['ktl'] },
  { id: 'hom', nameZh: '何文田', nameEn: 'Ho Man Tin', lat: 22.3094, lng: 114.1828, lines: ['ktl', 'tml'] },
  { id: 'skm', nameZh: '石硤尾', nameEn: 'Shek Kip Mei', lat: 22.332, lng: 114.1686, lines: ['ktl'] },
  { id: 'kot', nameZh: '九龍塘', nameEn: 'Kowloon Tong', lat: 22.3369, lng: 114.1761, lines: ['ktl', 'eal'] },
  { id: 'lof', nameZh: '樂富', nameEn: 'Lok Fu', lat: 22.3381, lng: 114.1871, lines: ['ktl'] },
  { id: 'wts', nameZh: '黃大仙', nameEn: 'Wong Tai Sin', lat: 22.3418, lng: 114.1939, lines: ['ktl'] },
  { id: 'dih', nameZh: '鑽石山', nameEn: 'Diamond Hill', lat: 22.34, lng: 114.2016, lines: ['ktl', 'tml'] },
  { id: 'chh', nameZh: '彩虹', nameEn: 'Choi Hung', lat: 22.3348, lng: 114.2089, lines: ['ktl'] },
  { id: 'kob', nameZh: '九龍灣', nameEn: 'Kowloon Bay', lat: 22.3235, lng: 114.2141, lines: ['ktl'] },
  { id: 'ntk', nameZh: '牛頭角', nameEn: 'Ngau Tau Kok', lat: 22.3154, lng: 114.2191, lines: ['ktl'] },
  { id: 'kwt', nameZh: '觀塘', nameEn: 'Kwun Tong', lat: 22.3122, lng: 114.2263, lines: ['ktl'] },
  { id: 'lat', nameZh: '藍田', nameEn: 'Lam Tin', lat: 22.3067, lng: 114.233, lines: ['ktl'] },
  { id: 'yat', nameZh: '油塘', nameEn: 'Yau Tong', lat: 22.2978, lng: 114.2372, lines: ['ktl', 'tkl'] },
  { id: 'tik', nameZh: '調景嶺', nameEn: 'Tiu Keng Leng', lat: 22.3042, lng: 114.2525, lines: ['ktl', 'tkl'] },

  // Tseung Kwan O Line
  { id: 'tko', nameZh: '將軍澳', nameEn: 'Tseung Kwan O', lat: 22.3074, lng: 114.26, lines: ['tkl'] },
  { id: 'hah', nameZh: '坑口', nameEn: 'Hang Hau', lat: 22.3157, lng: 114.2644, lines: ['tkl'] },
  { id: 'poa', nameZh: '寶琳', nameEn: 'Po Lam', lat: 22.3226, lng: 114.2581, lines: ['tkl'] },
  { id: 'lhp', nameZh: '康城', nameEn: 'LOHAS Park', lat: 22.2957, lng: 114.2689, lines: ['tkl'] },

  // East Rail Line
  { id: 'huh', nameZh: '紅磡', nameEn: 'Hung Hom', lat: 22.3029, lng: 114.1816, lines: ['eal', 'tml'] },
  { id: 'mkk', nameZh: '旺角東', nameEn: 'Mong Kok East', lat: 22.3222, lng: 114.1728, lines: ['eal'] },
  { id: 'taw', nameZh: '大圍', nameEn: 'Tai Wai', lat: 22.373, lng: 114.1786, lines: ['eal', 'tml'] },
  { id: 'sht', nameZh: '沙田', nameEn: 'Sha Tin', lat: 22.3826, lng: 114.1879, lines: ['eal'] },
  { id: 'fot', nameZh: '火炭', nameEn: 'Fo Tan', lat: 22.3955, lng: 114.1983, lines: ['eal'] },
  { id: 'uni', nameZh: '大學', nameEn: 'University', lat: 22.4133, lng: 114.2102, lines: ['eal'] },
  { id: 'tap', nameZh: '大埔墟', nameEn: 'Tai Po Market', lat: 22.4447, lng: 114.1704, lines: ['eal'] },
  { id: 'two', nameZh: '太和', nameEn: 'Tai Wo', lat: 22.4511, lng: 114.1612, lines: ['eal'] },
  { id: 'fan', nameZh: '粉嶺', nameEn: 'Fanling', lat: 22.4922, lng: 114.1387, lines: ['eal'] },
  { id: 'shs', nameZh: '上水', nameEn: 'Sheung Shui', lat: 22.5011, lng: 114.1279, lines: ['eal'] },

  // Tuen Ma Line
  { id: 'mos', nameZh: '馬鞍山', nameEn: 'Ma On Shan', lat: 22.4247, lng: 114.2317, lines: ['tml'] },
  { id: 'shm', nameZh: '石門', nameEn: 'Shek Mun', lat: 22.3879, lng: 114.2084, lines: ['tml'] },
  { id: 'kat', nameZh: '啟德', nameEn: 'Kai Tak', lat: 22.3304, lng: 114.1994, lines: ['tml'] },
  { id: 'suw', nameZh: '宋皇臺', nameEn: 'Sung Wong Toi', lat: 22.326, lng: 114.1912, lines: ['tml'] },
  { id: 'tkw', nameZh: '土瓜灣', nameEn: 'To Kwa Wan', lat: 22.3173, lng: 114.1874, lines: ['tml'] },
  { id: 'nac', nameZh: '南昌', nameEn: 'Nam Cheong', lat: 22.3268, lng: 114.1534, lines: ['tml', 'tcl'] },
  { id: 'tww', nameZh: '荃灣西', nameEn: 'Tsuen Wan West', lat: 22.3686, lng: 114.1097, lines: ['tml'] },
  { id: 'ksr', nameZh: '錦上路', nameEn: 'Kam Sheung Road', lat: 22.4348, lng: 114.0633, lines: ['tml'] },
  { id: 'yul', nameZh: '元朗', nameEn: 'Yuen Long', lat: 22.446, lng: 114.0352, lines: ['tml'] },
  { id: 'lop', nameZh: '朗屏', nameEn: 'Long Ping', lat: 22.4478, lng: 114.0253, lines: ['tml'] },
  { id: 'tis', nameZh: '天水圍', nameEn: 'Tin Shui Wai', lat: 22.4481, lng: 114.0042, lines: ['tml'] },
  { id: 'tum', nameZh: '屯門', nameEn: 'Tuen Mun', lat: 22.3953, lng: 113.9731, lines: ['tml'] },

  // Tung Chung Line
  { id: 'oly', nameZh: '奧運', nameEn: 'Olympic', lat: 22.3178, lng: 114.1603, lines: ['tcl'] },
  { id: 'tsy', nameZh: '青衣', nameEn: 'Tsing Yi', lat: 22.3585, lng: 114.107, lines: ['tcl'] },
  { id: 'tuc', nameZh: '東涌', nameEn: 'Tung Chung', lat: 22.2891, lng: 113.9412, lines: ['tcl'] },
];

/**
 * Exact coordinates for all 95+ Hong Kong districts, estates, and landmarks appearing in the 256-gym directory.
 */
const HK_LOCATION_COORDS: Record<string, [number, number]> = {
  // Specific malls & landmarks first
  MegaBox: [22.3201, 114.2087],
  又一城: [22.3372, 114.1743],
  啟德零售館: [22.3248, 114.1972],
  海濱匯: [22.3133, 114.2151],
  太古坊: [22.2869, 114.2116],
  科學園: [22.4265, 114.2116],
  麗港城: [22.306, 114.2279],
  鯉景灣: [22.2844, 114.2229],
  愉景灣: [22.2952, 114.0172],
  珀麗灣: [22.3504, 114.0604],
  西沙: [22.4281, 114.2654],
  安達臣: [22.3228, 114.2367],
  寶達: [22.3182, 114.2366],
  順利: [22.3324, 114.2266],
  順安: [22.3271, 114.2277],
  樂華: [22.3212, 114.2211],

  // HK Island
  薄扶林: [22.2615, 114.1329],
  堅尼地城: [22.2816, 114.1286],
  西環: [22.2845, 114.1365],
  西營盤: [22.2862, 114.1422],
  上環: [22.2867, 114.1516],
  中環: [22.2819, 114.1582],
  金鐘: [22.279, 114.1646],
  灣仔: [22.2775, 114.1731],
  跑馬地: [22.2694, 114.1842],
  銅鑼灣: [22.2801, 114.1846],
  天后: [22.2827, 114.1917],
  炮台山: [22.2882, 114.1937],
  北角: [22.2909, 114.2007],
  鰂魚涌: [22.2879, 114.2096],
  太古: [22.2846, 114.2166],
  西灣河: [22.2818, 114.222],
  筲箕灣: [22.2791, 114.2291],
  杏花邨: [22.2768, 114.2397],
  柴灣: [22.2643, 114.2371],
  小西灣: [22.2633, 114.2498],
  香港仔: [22.248, 114.1552],
  鴨脷洲: [22.2431, 114.1544],
  海怡半島: [22.2426, 114.1492],
  黃竹坑: [22.2481, 114.1683],

  // Kowloon
  尖沙咀: [22.2975, 114.1722],
  佐敦: [22.3049, 114.1717],
  油麻地: [22.313, 114.1707],
  旺角: [22.3193, 114.1694],
  太子: [22.3245, 114.1683],
  大角咀: [22.3208, 114.1604],
  深水埗: [22.3307, 114.1622],
  南昌: [22.3268, 114.1534],
  長沙灣: [22.3354, 114.1564],
  荔枝角: [22.3373, 114.1483],
  美孚: [22.3381, 114.1376],
  紅磡: [22.3054, 114.1869],
  何文田: [22.3125, 114.1812],
  土瓜灣: [22.3173, 114.1874],
  九龍城: [22.3282, 114.1897],
  新蒲崗: [22.3358, 114.1977],
  慈雲山: [22.3484, 114.2016],
  樂富: [22.3381, 114.1871],
  黃大仙: [22.3418, 114.1939],
  九龍灣: [22.3235, 114.2108],
  觀塘: [22.3122, 114.2263],
  藍田: [22.3067, 114.233],
  油塘: [22.2978, 114.2372],

  // New Territories & Islands
  葵涌: [22.3622, 114.1319],
  葵興: [22.3632, 114.1312],
  葵芳: [22.3569, 114.1279],
  葵盛: [22.3627, 114.1235],
  大窩口: [22.3708, 114.1251],
  荃灣: [22.3728, 114.1173],
  荃灣西: [22.3686, 114.1097],
  深井: [22.3672, 114.0609],
  青衣: [22.3585, 114.107],
  沙田: [22.3826, 114.1879],
  大圍: [22.373, 114.1786],
  火炭: [22.3955, 114.1983],
  石門: [22.3879, 114.2084],
  馬鞍山: [22.4247, 114.2317],
  大埔: [22.4485, 114.1672],
  太和: [22.4511, 114.1612],
  粉嶺: [22.4922, 114.1387],
  上水: [22.5011, 114.1279],
  將軍澳: [22.3074, 114.26],
  寶琳: [22.3226, 114.2581],
  西貢: [22.3818, 114.2709],
  屯門: [22.3953, 113.9731],
  洪水橋: [22.4342, 113.9949],
  元朗: [22.4449, 114.0282],
  天水圍: [22.4573, 114.0024],
  錦上路: [22.4348, 114.0633],
  東涌: [22.2891, 113.9412],
  長洲: [22.2088, 114.0289],
};

// Extra fine-grained keyword hints from address / MTR description
const ADDRESS_HINT_COORDS: Array<[string, [number, number]]> = [
  ['康城', [22.2957, 114.2689]],
  ['坑口', [22.3157, 114.2644]],
  ['調景嶺', [22.3042, 114.2525]],
  ['鑽石山', [22.34, 114.2016]],
  ['彩虹', [22.3348, 114.2089]],
  ['牛頭角', [22.3154, 114.2191]],
  ['石硤尾', [22.332, 114.1686]],
  ['奧運', [22.3178, 114.1603]],
  ['黃埔', [22.305, 114.1897]],
  ['九龍塘', [22.3369, 114.1761]],
  ['香港大學', [22.284, 114.1355]],
  ['利東', [22.2423, 114.1561]],
  ['朗屏', [22.4478, 114.0253]],
  ['旺角東', [22.3222, 114.1728]],
  ['烏溪沙', [22.4294, 114.2439]],
  ['第一城', [22.3863, 114.2039]],
  ['顯徑', [22.3646, 114.171]],
  ['啟德', [22.3304, 114.1994]],
  ['宋皇臺', [22.326, 114.1912]],
  ['兆康', [22.4119, 113.9788]],
];

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Resolves Hong Kong WGS-84 coordinates for any gym in the directory,
 * adding a tiny deterministic ~100m offset so co-located chain branches
 * render as distinct pins on the interactive map.
 */
export function getGymCoords(gym: Pick<HkGym, 'id' | 'districtZh' | 'nameZh' | 'mtrZh' | 'region'>): {
  lat: number;
  lng: number;
} {
  let base: [number, number] | undefined;

  const combinedText = `${gym.nameZh} ${gym.mtrZh}`;
  for (const [kw, coord] of ADDRESS_HINT_COORDS) {
    if (combinedText.includes(kw)) {
      base = coord;
      break;
    }
  }

  if (!base) {
    const cleanDist = gym.districtZh
      .replace(/(第[二三四五六七八九十]+分店|分店|\(.*?\)|（.*?）)/g, '')
      .trim();
    base = HK_LOCATION_COORDS[cleanDist];
    if (!base) {
      for (const [k, coord] of Object.entries(HK_LOCATION_COORDS)) {
        if (cleanDist.includes(k) || combinedText.includes(k)) {
          base = coord;
          break;
        }
      }
    }
  }

  if (!base) {
    if (gym.region === 'hk-island') base = [22.279, 114.175];
    else if (gym.region === 'new-territories') base = [22.382, 114.15];
    else if (gym.region === 'islands') base = [22.289, 113.941];
    else base = [22.319, 114.175];
  }

  const h = deterministicHash(gym.id);
  const angle = ((h % 360) * Math.PI) / 180;
  const radius = 0.00055 + (((h >>> 9) % 100) / 100) * 0.0012; // ~60m - 190m spread
  return {
    lat: Number((base[0] + Math.sin(angle) * radius).toFixed(5)),
    lng: Number((base[1] + Math.cos(angle) * radius * 1.08).toFixed(5)),
  };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistanceWalk(km: number, isZh: boolean): string {
  const walkMin = Math.max(1, Math.round((km * 1000) / 78)); // ~4.7 km/h HK walking pace
  if (km < 1) {
    const m = Math.max(30, Math.round((km * 1000) / 10) * 10);
    return isZh ? `${m}m · 步約 ${walkMin} 分鐘` : `${m}m · ~${walkMin}m walk`;
  }
  const kmStr = km < 10 ? km.toFixed(1) : Math.round(km).toString();
  if (walkMin <= 25) {
    return isZh ? `${kmStr} km · 步約 ${walkMin} 分鐘` : `${kmStr} km · ~${walkMin}m walk`;
  }
  return `${kmStr} km`;
}

export function findNearestMtr(lat: number, lng: number): { station: MtrStation; distanceKm: number } {
  let best = HK_MTR_STATIONS[0];
  let bestDist = Infinity;
  for (const st of HK_MTR_STATIONS) {
    const d = haversineKm(lat, lng, st.lat, st.lng);
    if (d < bestDist) {
      bestDist = d;
      best = st;
    }
  }
  return { station: best, distanceKm: bestDist };
}
