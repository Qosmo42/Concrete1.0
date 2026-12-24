import { romaji } from "./romaji";

const KANA: Record<string, string> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", を: "wo", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  しゃ: "sha", しゅ: "shu", しょ: "sho",
  ちゃ: "cha", ちゅ: "chu", ちょ: "cho",
  じゃ: "ja", じゅ: "ju", じょ: "jo",
  きゃ: "kya", きゅ: "kyu", きょ: "kyo",
  ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo",
  にゃ: "nya", にゅ: "nyu", にょ: "nyo",
  ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo",
  びゃ: "bya", びゅ: "byu", びょ: "byo",
  ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo",
  みゃ: "mya", みゅ: "myu", みょ: "myo",
  りゃ: "rya", りゅ: "ryu", りょ: "ryo",
  っ: "",
};

const HIRA: Record<string, string> = {};
for (const [kana, rom] of Object.entries(KANA)) {
  if (rom && !(rom in HIRA)) HIRA[rom] = kana;
}

// Ejaan alternatif (Kunrei-shiki dan kebiasaan pelajar).
const ALIASES: Record<string, string> = {
  si: "し", ti: "ち", tu: "つ", hu: "ふ", zi: "じ",
  sya: "しゃ", syu: "しゅ", syo: "しょ",
  tya: "ちゃ", tyu: "ちゅ", tyo: "ちょ",
  zya: "じゃ", zyu: "じゅ", zyo: "じょ",
  di: "ぢ", du: "づ",
};

const KANA_ONLY = /[\u3040-\u309f]/;
const MACRONS: Record<string, string> = {
  ā: "aa", ī: "ii", ū: "uu", ē: "ee", ō: "ou",
};

function convertToken(token: string): string {
  let out = "";
  const s = token.toLowerCase();
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c === "n" && s[i + 1] === "'") {
      out += "ん";
      i++;
      continue;
    }
    if (c === "m" && /[bp]/.test(s[i + 1] ?? "")) {
      out += "ん";
      continue;
    }
    const ch = s[i + 1];
    if (ch && ch === c && !/[aeioun]/.test(c)) {
      out += "っ";
      continue;
    }
    if (c === "n" && (!ch || !/[aiueoy]/.test(ch))) {
      out += "ん";
      continue;
    }
    let matched = "";
    for (let len = 3; len >= 1; len--) {
      const part = s.slice(i, i + len);
      if (part.length < len) continue;
      const kana = ALIASES[part] ?? HIRA[part];
      if (kana) {
        matched = kana;
        i += len - 1;
        break;
      }
    }
    out += matched || c;
  }
  return out;
}

/** Ubah input siswa (romaji atau hiragana) menjadi hiragana. */
export function toHiragana(raw: string): string {
  const text = raw
    .trim()
    .replace(/[āīūēō]/gi, (m) => MACRONS[m.toLowerCase()] ?? m);
  let out = "";
  let latin = "";
  const flush = () => {
    if (!latin) return;
    out += latin
      .split(/\s+/)
      .filter(Boolean)
      .map(convertToken)
      .join(" ");
    latin = "";
  };
  for (const char of text) {
    if (KANA_ONLY.test(char)) {
      flush();
      out += char;
    } else {
      latin += char;
    }
  }
  flush();
  return out.replace(/[^\u3040-\u309f\s]/g, "").replace(/\s+/g, " ").trim();
}

/** Bentuk longgar untuk pencocokan: variasi ejaan & vokal panjang disamakan. */
export function looseRomaji(text: string): string {
  let s = KANA_ONLY.test(text) ? romaji(text) : text.toLowerCase();
  s = s
    .replace(/sha|sya/g, "sha")
    .replace(/shi|si/g, "shi")
    .replace(/shu|syu/g, "shu")
    .replace(/sho|syo/g, "sho")
    .replace(/chi|ti/g, "chi")
    .replace(/tsu|tu/g, "tsu")
    .replace(/fu|hu/g, "fu")
    .replace(/ji|zi/g, "ji")
    .replace(/ou|oo/g, "o")
    .replace(/uu/g, "u")
    .replace(/aa/g, "a")
    .replace(/ii/g, "i")
    .replace(/ee|ei/g, "e")
    .replace(/[^a-z]/g, "");
  return s;
}

/** Hiragana kanonik: おお/おう disamakan agar token cocok. */
export function canonicalKana(text: string): string {
  return text.replace(/[^\u3040-\u309f]/g, "").replace(/おお/g, "おう");
}

/** Partikel dengan bunyi sama dianggap setara (wa=は, o=を, e=へ). */
export function particleKey(kana: string): string {
  const first = kana[0] ?? "";
  if (first === "わ") return "は";
  if (first === "お") return "を";
  if (first === "え") return "へ";
  return first;
}
