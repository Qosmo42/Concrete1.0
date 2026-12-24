// Rules that decide whether a YouTube video belongs on a channel.
// Shared by the quarterly updater. Titles must name a year from 1990 to 2009 (C.E. or พ.ศ.).

export const FIRST_YEAR = 1990, LAST_YEAR = 2009;
const BE = y => y + 543;

// keywords a title must contain for each channel
export const KEY = {
  music: /\bMV\b|music\s*video|official|เพลง|มิวสิค/i,
  idents: /ไตเติ้ลช่อง|ident|ปิดสถานี|เปิดสถานี|ผังรายการ|แจ้งผัง|station|โลโก้ช่อง|logo|ช่วงเปลี่ยนรายการ|ไตเติ้ล\s*ช่อง|ทีวีพูล|ช่อง\s*(3|5|7|9|11)\b.*(ไตเติ้ล|ident|ปิด|เปิด)|ITV.*(ไตเติ้ล|ident)/i,
  ads: /โฆษณา|TVC|commercial|\bCM\b|\bad\b|advert/i,
  lakorn: /ละคร|lakorn|เพลงประกอบ|\bOST\b|opening title|throwback drama|drama/i,
  kids: /การ์ตูน|cartoon|anime|อนิเมะ|รายการเด็ก|ซุปเปอร์จิ๋ว|ดราก้อนบอล|โดราเอมอน|โดเรมอน|เซเลอร์มูน|ขบวนการ|ไอ้มดแดง|อุลตร้าแมน|ultraman|โปเกมอน|pokemon|ชินจัง|โคนัน|ดิจิมอน|มาสค์ไรเดอร์|พากย์ไทย|เจ้าขุนทอง|ผึ้งน้อย|ช่อง\s*9.*การ์ตูน/i,
  movies: /ตัวอย่าง|trailer|teaser|ภาพยนตร์|หนังไทย/i,
  news: /ข่าว|news|เพลงชาติ|แถลง|ประกาศ|รายงานพิเศษ|เหตุการณ์/i,
  variety: /เกมโชว์|game\s*show|วาไรตี้|variety|ชิงร้อย|เวทีทอง|คุณพระช่วย|ทไวไลท์|ปลดหนี้|แฟนพันธุ์แท้|แฟน พันธุ์แท้|เกมทศกัณฐ์|ตีสิบ|ระเบิดเถิดเทิง|ชิงช้าสวรรค์|เกมเศรษฐี|ยุทธการขยับเหงือก|เพชฌฆาตความเครียด|กิ๊กดู๋|คู่หูคู่ฮา|วิก 07|ทอล์คโชว์|talk show|โชว์|รายการ/i,
  // USA: American TV of the time. Titles are English, so this channel skips the Thai-only rule.
  usa: /commercials?\b|\bads?\b|music video|official (hd |4k |hq )?(music )?video|\bMTV\b|\bVH1\b|bumpers?\b|idents?\b|promos?\b|station id|sign[- ]?off|intro|opening|theme song|trailer|teaser|news|\b(NBC|ABC|CBS|FOX|PBS|WB|UPN|Nickelodeon|Cartoon Network|Disney Channel|TGIF|Toonami|Kids WB)\b/i,
  sports: /กีฬา|ฟุตบอล|football|soccer|มวย|boxing|ซีเกมส์|sea\s*games|เอเชียนเกมส์|asian\s*games|โอลิมปิก|olympic|ทีมชาติ|ไทยลีก|ตะกร้อ|วอลเลย์|แบดมินตัน|เทนนิส|ภราดร|สมรักษ์|เกียรติศักดิ์|ซิโก้|world\s*cup|ฟุตซอล|futsal|กอล์ฟ|ยกน้ำหนัก/i,
};
// longest clip allowed per channel, in seconds
export const MAXLEN = { music: 600, idents: 900, ads: 900, lakorn: 900, kids: 1800, movies: 600, news: 1800, variety: 2700, sports: 1800, usa: 1800 };

// never wanted, on any channel
const BAD = /reaction|รีแอค|รีแอ็ค|#shorts|\bshorts\b|คัฟเวอร์|\bcover\b|tiktok|ล้อเลียน|parody|remake|สปอย|สรุป|เล่าเรื่อง|รีวิว|review|\bAI\b|minecraft|roblox|gta|ดูดวง|ทำนาย|podcast|พอดแคสต์|live\b|ไลฟ์สด|ep\.?\s*\d{2,}|full\s*movie|เต็มเรื่อง|ดูหนังออนไลน์|202[0-9]|201[5-9]|25[6][0-9]/i;
const MUSIC_BAD = /karaoke|คาราโอเกะ|instrumental|เนื้อเพลง|lyrics?|remix|แดนซ์|dance\s*ver|เปียโน|piano|guitar|กีตาร์|ร้องสด|ประกวด|concert|คอนเสิร์ต|ไตเติ้ล|โฆษณา|ละคร/i;
// not American, for the USA channel
const NOT_US = /[\u0E00-\u0E7F]|\bUK\b|british|\bBBC\b|\bITV\b|channel 4|australia|aussie|canad|\bCBC\b|japan|\bCM\b|コマーシャル|[\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]|german|deutsch|french|france|español|mexic|brasil|brazil|ital|india|philippin|korea|dubbed|doblado|\bNZ\b|new zealand|TVNZ|\basia|premios|pro tv|\bTV ?[1-9]\b|romania|norw|dansk|danish|swed|dutch|nederland|polsk|poland|russia|turk|greek|arab|europe|latin|argentin|chile|colombia|peru\b|venezuel|ireland|irish|scotland|singapore|malaysia|indonesia|vietnam|hong kong|taiwan|chin(a|ese)|world cup|eurovision|\bA[- ]Channel\b|\bCTV\b|global tv|\bYTV\b|muchmusic|teletoon|\bRTL\b|\bZDF\b|\bTF1\b|\bRAI\b|\bTVE\b|\bSBS\b|nine network|seven network|network ten|mytv|calgary|scottish|aktuellt|channel 9|rai ?uno|\brai\b|rete ?4|handan|\bRCTV\b|neighbours|millennium dome|swiss chalet|\bPH\b|shakthi|studio 23|holden|imedi|toonami la\b|cbeebies|cheez tv|the one show|werbung|zee tv|fifth gear|ginebra|tv patrol|\bUBC\b|renault|vauxhall|reklama|uefa|\beuro\b|twisties|ampuh|\bOBB\b|indosiar|\bRCTI\b|\bSCTV\b|\bTPI\b|\bABS-CBN|\bGMA\b|\bTVB\b|\bNHK\b|\bKBS\b|\bMBC\b|\bSBT\b|globo|televisa|\bCanal\b|\bTVI\b|\bSIC\b|\bRTP\b|\bNRK\b|\bSVT\b|\bDR1\b|\bYLE\b|\bORF\b|\bSRF\b|\bRTÉ\b|\bSTV\b|\bUTV\b|\bHTV\b|\bGMTV\b|\bCITV\b|\bCBBC\b|\bCITV\b|\bnickelodeon uk|\bsky one|\bfoxtel|\bABC1\b|\bABC2\b|\bTVO\b|[ñãõçâêôàèìòùäöüß¿¡]/i;
const FOREIGN_FILMS = /ตัวอย่างเสียงโรง|ricky|hard\s*boiled|cold war|fargo|the mask|ก๊อดซิลล่า|day after tomorrow|wind chill|เดธโน้ต|ดาราภาพยนตร์|รวมตัวอย่างรายการ|อนุทิน|ภาพยนตร์สั้น|หนังไทยสั้น|ม้วนที่ไม่มีชื่อ|แนะนำหนังไทย|ฉากหนัง|ชวนดู/i;

// the year a title names; null when there is none in range, or it also names a recent year (a look-back video)
export function yearOf(t) {
  const ys = [];
  for (const m of t.matchAll(/(?<!\d)(25[2-6]\d)(?!\d)/g)) ys.push(+m[1] - 543);
  for (const m of t.matchAll(/(?<!\d)((?:19|20)\d\d)(?!\d)/g)) ys.push(+m[1]);
  const ok = ys.filter(y => y >= FIRST_YEAR && y <= LAST_YEAR);
  if (!ok.length) return null;
  if (ys.some(y => y > LAST_YEAR && y < 2100)) return null;
  return ok[0];
}

export const cleanTitle = t => t.replace(/\s+/g, " ").replace(/^[\s|\-–]+|[\s|\-–]+$/g, "").slice(0, 96);

// does this title (with this length in seconds) belong on channel k? returns its year, or null
export function accept(k, t, len) {
  if (!KEY[k] || !KEY[k].test(t) || BAD.test(t)) return null;
  if (k === "usa") {
    if (NOT_US.test(t) || /karaoke|lyrics?|instrumental|remix|full (episode|game|broadcast)|gameplay|guess the|kids? knows|best ads|hot mess|concert|perform|interrupts|acoustic|award show/i.test(t)) return null;
    if (!len || len < 8 || len > MAXLEN[k]) return null;
    return yearOf(t);
  }
  if (!/[\u0E00-\u0E7F]|thai/i.test(t)) return null;                                  // Thai content only
  if (k !== "ads" && k !== "kids" && /โฆษณา|commercial|\bTVC\b/i.test(t)) return null;  // ads go on the ads channel
  if (k === "music" && MUSIC_BAD.test(t)) return null;
  if (k === "lakorn" && /ข่าว|news|เกม|game|รายการ/i.test(t)) return null;
  if (k === "kids" && /ข่าว|news|วันเด็ก|นิตยสาร/i.test(t)) return null;
  if (k === "movies") {
    if (/ละคร|ซับไทย|ซีซั่น|season|\bMV\b|สรรเสริญ/i.test(t) || FOREIGN_FILMS.test(t)) return null;
    // the film's own name must be Thai, not just the words "trailer" or "Thai dub"
    if (!/[\u0E00-\u0E7F]/.test(t.replace(/ตัวอย่างภาพยนตร์|ตัวอย่างหนัง|ตัวอย่าง|ภาพยนตร์|หนังไทย|หนัง|พากย์ไทย|ฉาก|เรื่อง|คลิปเก่า|ปี|พ\.ศ\./g, ""))) return null;
  }
  if (!len || len < 8 || len > MAXLEN[k]) return null;
  return yearOf(t);
}

// searches tied to one year, per channel (the updater rotates through these, a slice per run)
export const YEAR_QUERIES = {
  music: y => [`เพลงฮิต ${BE(y)}`, `MV เพลงไทย ${BE(y)}`],
  ads: y => [`โฆษณา ${BE(y)}`, `โฆษณาเก่า ปี ${BE(y)}`, `Thai commercial ${y}`],
  lakorn: y => [`ไตเติ้ลละคร ${BE(y)}`, `ละครช่อง7 ${BE(y)} เพลงประกอบ`, `ละครช่อง3 ${BE(y)}`],
  kids: y => [`การ์ตูนช่อง9 ${BE(y)}`, `ช่อง9การ์ตูน ${BE(y)}`, `การ์ตูนช่อง7 ${BE(y)}`],
  movies: y => [`ตัวอย่างหนังไทย ${BE(y)}`, `หนังไทย ${BE(y)} ตัวอย่าง`, `trailer หนังไทย ${y}`],
  news: y => [`ข่าว ${BE(y)} ช่อง`, `ข่าวภาคค่ำ ${BE(y)}`],
  variety: y => [`เกมโชว์ ${BE(y)}`, `รายการทีวี ${BE(y)} วาไรตี้`],
  sports: y => [`ฟุตบอลไทย ${BE(y)}`, `ซีเกมส์ ${BE(y)}`, `ข่าวกีฬา ${BE(y)}`],
  idents: y => [`ไตเติ้ลช่อง ${BE(y)}`, `ident ช่อง ${BE(y)}`, `ปิดสถานี ${BE(y)}`],
  usa: y => [`${y} commercials`, `${y} TV promos bumpers`],
};
// broad searches limited to videos uploaded since the last run, newest first
export const RECENT_QUERIES = {
  music: ["เพลงฮิต ยุค 90", "เพลงฮิต ยุค 2000", "MV เพลงไทย พ.ศ. 25"],
  ads: ["โฆษณาเก่า", "Thai commercial 199", "Thai commercial 200"],
  lakorn: ["ไตเติ้ลละคร", "เพลงประกอบละคร เก่า"],
  kids: ["การ์ตูนช่อง 9", "รายการเด็ก เก่า"],
  movies: ["ตัวอย่างภาพยนตร์ไทย เก่า", "ตัวอย่างหนังไทย ปี 25"],
  news: ["ข่าวภาคค่ำ ปี 25", "ข่าวเก่า ช่อง"],
  variety: ["เกมโชว์ เก่า", "รายการทีวีเก่า"],
  sports: ["ข่าวกีฬา ปี 25", "ฟุตบอลไทย คลาสสิก"],
  idents: ["ไตเติ้ลช่อง", "ปิดสถานี", "ident ช่อง"],
  usa: ["90s commercials", "2000s commercials", "90s TV bumpers"],
};
// channels that search YouTube as seen from another country, in another language
export const SEARCH_REGION = { usa: { regionCode: "US", relevanceLanguage: "en" } };
export function allYearQueries() {
  const out = [];
  for (let y = FIRST_YEAR; y <= LAST_YEAR; y++) for (const k in YEAR_QUERIES) for (const q of YEAR_QUERIES[k](y)) out.push([k, q]);
  return out;
}
