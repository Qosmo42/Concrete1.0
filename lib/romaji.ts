const KM: Record<string, string | undefined> = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", を: "o", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
};

const YO: Record<string, string | undefined> = { ゃ: "a", ゅ: "u", ょ: "o" };

export function romaji(s: string): string {
  let out = "";
  let dbl = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === undefined) continue;
    const n = s[i + 1];
    if (c === "っ") {
      dbl = true;
      continue;
    }
    let r = KM[c];
    if (r === undefined) {
      out += c;
      dbl = false;
      continue;
    }
    const y = n ? YO[n] : undefined;
    if (n && y) {
      r = /^(shi|chi|ji)$/.test(r) ? r.slice(0, -1) + y : r.slice(0, -1) + "y" + y;
      i++;
    }
    if (c === "ん" && n && "あいうえおやゆよ".includes(n)) r = "n'";
    if (dbl) {
      r = (r[0] === "c" ? "t" : r[0]) + r;
      dbl = false;
    }
    out += r;
  }
  return out;
}

export const ROM_TABLES = new Set<string>([
  "t5", "t6", "t7", "t8", "t9", "t10", "t12", "t13", "t14", "t15", "t16",
  "t17", "t18", "t19", "t20", "t21", "t22", "t23", "t24", "t25", "t26",
  "t27", "t28", "t29", "t30", "t31", "t32", "t33", "t34", "t35", "t36",
]);
