import type {
  ExamChoicePart,
  ExamChoiceQuestion,
  ExamEssayPart,
  ExamSet,
} from "./examTypes";

const A_SOAL: ExamChoiceQuestion[] = [
  { no: 1, teks: "のみます", romaji: "nomimasu", arti: "minum (sopan)", pilihan: { a: "のむ", b: "のる", c: "よむ", d: "すむ" }, jawaban: "a", penjelasan: "のみます berasal dari のむ (kelompok I). のる → のります, よむ → よみます, すむ → すみます." },
  { no: 2, teks: "かきます", romaji: "kakimasu", arti: "menulis (sopan)", pilihan: { a: "かかる", b: "かく", c: "かう", d: "きく" }, jawaban: "b", penjelasan: "かきます berasal dari かく (kelompok I). かかる → かかります, かう → かいます, きく → ききます." },
  { no: 3, teks: "たべません", romaji: "tabemasen", arti: "tidak makan (sopan)", pilihan: { a: "でる", b: "みる", c: "たべる", d: "ねる" }, jawaban: "c", penjelasan: "たべません berasal dari たべる (kelompok II). でる → でません, みる → みません, ねる → ねません." },
  { no: 4, teks: "あそびます", romaji: "asobimasu", arti: "bermain (sopan)", pilihan: { a: "あう", b: "あそぶ", c: "およぐ", d: "はしる" }, jawaban: "b", penjelasan: "あそびます berasal dari あそぶ (kelompok I, akhiran ぶ → び). あう → あいます, およぐ → およぎます." },
  { no: 5, teks: "よみません", romaji: "yomimasen", arti: "tidak membaca (sopan)", pilihan: { a: "のむ", b: "すむ", c: "よむ", d: "あるく" }, jawaban: "c", penjelasan: "よみません berasal dari よむ (kelompok I). のむ → のみません, すむ → すみません, あるく → あるきません." },
  { no: 6, teks: "およいだ", romaji: "oyoida", arti: "berenang (lampau biasa)", pilihan: { a: "あるく", b: "およぐ", c: "はしる", d: "いく" }, jawaban: "b", penjelasan: "Akhiran ぐ → いだ: およぐ → およいだ. あるく → あるいた, はしる → はしった, いく → いった." },
  { no: 7, teks: "かえった", romaji: "kaetta", arti: "pulang (lampau biasa)", pilihan: { a: "かう", b: "かえる", c: "かかる", d: "かく" }, jawaban: "b", penjelasan: "かえる termasuk kelompok I meski berakhiran る: かえって / かえった. かう → かった, かかる → かかった." },
  { no: 8, teks: "いきました", romaji: "ikimashita", arti: "pergi (lampau sopan)", pilihan: { a: "きく", b: "あるく", c: "いく", d: "はたらく" }, jawaban: "c", penjelasan: "いきました berasal dari いく (kelompok I). きく → ききました, あるく → あるきました." },
  { no: 9, teks: "こない", romaji: "konai", arti: "tidak datang (biasa)", pilihan: { a: "きる", b: "くる", c: "する", d: "いく" }, jawaban: "b", penjelasan: "くる tidak beraturan: kamus くる, bentuk ない こない. きる → きない, する → しない, いく → いかない." },
  { no: 10, teks: "しません", romaji: "shimasen", arti: "tidak melakukan (sopan)", pilihan: { a: "しる", b: "しめる", c: "する", d: "でる" }, jawaban: "c", penjelasan: "する tidak beraturan: しません. しる → しりません, しめる → しめません." },
  { no: 11, teks: "たかくなかった", romaji: "takakunakatta", arti: "tidak mahal (lampau)", pilihan: { a: "ひくい", b: "やすい", c: "たかい", d: "ちかい" }, jawaban: "c", penjelasan: "い-adjektiva: たかい → たかくない → たかくなかった. ひくい → ひくくなかった." },
  { no: 12, teks: "おおきくない", romaji: "ookikunai", arti: "tidak besar", pilihan: { a: "おおきい", b: "ちいさい", c: "ながい", d: "ひろい" }, jawaban: "a", penjelasan: "おおきい → おおきくない (い → く + ない). ちいさい → ちいさくない, ながい → ながくない." },
  { no: 13, teks: "いそがしかった", romaji: "isogashikatta", arti: "sibuk (lampau)", pilihan: { a: "はやい", b: "おそい", c: "ひま", d: "いそがしい" }, jawaban: "d", penjelasan: "いそがしい → いそがしかった. ひま adalah な-adjektiva, bentuk lampaunya ひま でした." },
  { no: 14, teks: "すずしくない", romaji: "suzushikunai", arti: "tidak sejuk", pilihan: { a: "あつい", b: "さむい", c: "すずしい", d: "つめたい" }, jawaban: "c", penjelasan: "すずしい → すずしくない. あつい → あつくない, さむい → さむくない." },
  { no: 15, teks: "はたらきません", romaji: "hatarakimasen", arti: "tidak bekerja (sopan)", pilihan: { a: "あるく", b: "はしる", c: "およぐ", d: "はたらく" }, jawaban: "d", penjelasan: "はたらきません berasal dari はたらく (kelompok I). あるく → あるきません, はしる → はしりません." },
  { no: 16, teks: "つくりました", romaji: "tsukurimashita", arti: "membuat (lampau sopan)", pilihan: { a: "とる", b: "つかう", c: "まつ", d: "つくる" }, jawaban: "d", penjelasan: "つくりました berasal dari つくる (kelompok I). とる → とりました, つかう → つかいました." },
  { no: 17, teks: "あけません", romaji: "akemasen", arti: "tidak membuka (sopan)", pilihan: { a: "しめる", b: "でる", c: "あける", d: "つける" }, jawaban: "c", penjelasan: "あけません berasal dari あける (kelompok II). しめる → しめません, でる → でません." },
  { no: 18, teks: "ねました", romaji: "nemashita", arti: "tidur (lampau sopan)", pilihan: { a: "おきる", b: "みる", c: "たべる", d: "ねる" }, jawaban: "d", penjelasan: "ねました berasal dari ねる (kelompok II). おきる → おきました, みる → みました." },
  { no: 19, teks: "わからなかった", romaji: "wakaranakatta", arti: "tidak mengerti (lampau biasa)", pilihan: { a: "しる", b: "おぼえる", c: "ならう", d: "わかる" }, jawaban: "d", penjelasan: "Akhiran う menjadi わ pada bentuk ない: わかる → わからない → わからなかった. しる → しらなかった." },
  { no: 20, teks: "もたなかった", romaji: "motanakatta", arti: "tidak membawa (lampau biasa)", pilihan: { a: "まつ", b: "とる", c: "かう", d: "もつ" }, jawaban: "d", penjelasan: "もつ → もたない → もたなかった. まつ → またなかった, かう → かわなかった." },
];

export const PART_A: ExamChoicePart = {
  id: "A",
  judul: "A. Bentuk kamus",
  instruksiJp: "したの ことばの じびきの かたちは なんですか。",
  instruksiId: "Pilih bentuk kamus (じしょけい) dari kata yang ditampilkan.",
  soal: A_SOAL,
};

const B_SOAL: ExamChoiceQuestion[] = [
  { no: 1, teks: "しょくどうに （　）、ごはんを たべます。", kataDasar: "いく", artiKataDasar: "pergi", romaji: "shokudou ni iki, gohan o tabemasu", arti: "Pergi ke kantin, lalu makan nasi.", pilihan: { a: "いき", b: "いく", c: "いって", d: "いかない" }, jawaban: "a", penjelasan: "Bentuk ます tanpa ます (いき) menyambung dua kegiatan." },
  { no: 2, teks: "わたしは くるまを （　）。いつも でんしゃで いきます。", kataDasar: "もつ", artiKataDasar: "punya, membawa", romaji: "watashi wa kuruma o motanai. itsumo densha de ikimasu", arti: "Saya tidak punya mobil. Saya selalu pergi dengan kereta.", pilihan: { a: "もちます", b: "もたない", c: "もった", d: "もって" }, jawaban: "b", penjelasan: "Negatif biasa: もつ → もたない (akhiran つ → た)." },
  { no: 3, teks: "いっしょに こうえんへ （　）。", kataDasar: "いく", artiKataDasar: "pergi", romaji: "issho ni kouen e ikimashou", arti: "Mari pergi ke taman bersama.", pilihan: { a: "いきます", b: "いきましょう", c: "いかない", d: "いって" }, jawaban: "b", penjelasan: "Ajakan sopan: bentuk ます + ましょう (いきましょう)." },
  { no: 4, teks: "きのうの てんきは （　）。", kataDasar: "いい", artiKataDasar: "baik", romaji: "kinou no tenki wa yokunakatta desu", arti: "Cuaca kemarin tidak baik.", pilihan: { a: "よかった", b: "よくなかった", c: "いいくなかった", d: "よくない" }, jawaban: "b", penjelasan: "いい tidak beraturan: よくない → lampau よくなかった." },
  { no: 5, teks: "この へやは （　）、あかるいです。", kataDasar: "ひろい", artiKataDasar: "luas", romaji: "kono heya wa hirokute, akarui desu", arti: "Kamar ini luas dan terang.", pilihan: { a: "ひろくて", b: "ひろいで", c: "ひろく", d: "ひろかった" }, jawaban: "a", penjelasan: "Menyambung い-adjektiva: い → くて (ひろくて)." },
  { no: 6, teks: "わたしは へやを （　）しました。", kataDasar: "あかるい", artiKataDasar: "terang", romaji: "watashi wa heya o akaruku shimashita", arti: "Saya membuat kamar menjadi terang.", pilihan: { a: "あかるい", b: "あかるく", c: "あかるくて", d: "あかるかった" }, jawaban: "b", penjelasan: "Membuat jadi ...: い → く + しました (あかるく しました)." },
  { no: 7, teks: "がっこうで にほんごを （　）、うちで べんきょうします。", kataDasar: "ならう", artiKataDasar: "belajar (dari guru)", romaji: "gakkou de nihongo o narai, uchi de benkyou shimasu", arti: "Di sekolah belajar bahasa Jepang, lalu di rumah belajar.", pilihan: { a: "ならい", b: "ならう", c: "ならって", d: "ならわない" }, jawaban: "a", penjelasan: "Bentuk ます tanpa ます: ならいます → ならい." },
  { no: 8, teks: "この ほんは （　）ありません。", kataDasar: "むずかしい", artiKataDasar: "sulit", romaji: "kono hon wa muzukashiku arimasen", arti: "Buku ini tidak sulit.", pilihan: { a: "むずかしい", b: "むずかしく", c: "むずかしくて", d: "むずかしかった" }, jawaban: "b", penjelasan: "Negatif sopan い-adjektiva: い → く + ありません." },
  { no: 9, teks: "あしたは にちようびです。だから、がっこうへ （　）。", kataDasar: "いく", artiKataDasar: "pergi", romaji: "ashita wa nichiyoubi desu. dakara, gakkou e ikanai", arti: "Besok hari Minggu. Karena itu, tidak pergi ke sekolah.", pilihan: { a: "いきます", b: "いって", c: "いかない", d: "いった" }, jawaban: "c", penjelasan: "Bentuk ない biasa: いく → いかない." },
  { no: 10, teks: "けさ はやく （　）、さんぽしました。", kataDasar: "おきる", artiKataDasar: "bangun", romaji: "kesa hayaku okite, sanpo shimashita", arti: "Pagi ini bangun cepat, lalu berjalan-jalan.", pilihan: { a: "おきて", b: "おきた", c: "おきる", d: "おきない" }, jawaban: "a", penjelasan: "Menyambung kegiatan memakai bentuk て: おきる → おきて." },
  { no: 11, teks: "わたしは おかねを （　）。", kataDasar: "つかう", artiKataDasar: "memakai", romaji: "watashi wa okane o tsukawanai", arti: "Saya tidak memakai uang.", pilihan: { a: "つかいます", b: "つかって", c: "つかわない", d: "つかわなかった" }, jawaban: "c", penjelasan: "Akhiran う menjadi わ pada bentuk ない: つかう → つかわない." },
  { no: 12, teks: "あさ ごはんを （　）、がっこうへ いきます。", kataDasar: "たべる", artiKataDasar: "makan", romaji: "asa gohan o tabe, gakkou e ikimasu", arti: "Makan sarapan, lalu pergi ke sekolah.", pilihan: { a: "たべ", b: "たべる", c: "たべます", d: "たべない" }, jawaban: "a", penjelasan: "Bentuk ます tanpa ます: たべます → たべ." },
  { no: 13, teks: "ここに なまえを （　）ください。", kataDasar: "かく", artiKataDasar: "menulis", romaji: "koko ni namae o kaite kudasai", arti: "Tolong tulis nama di sini.", pilihan: { a: "かいて", b: "かく", c: "かいた", d: "かかない" }, jawaban: "a", penjelasan: "Pola てください: かく → かいて + ください." },
];

export const PART_B: ExamChoicePart = {
  id: "B",
  judul: "B. Ubah bentuk kata",
  instruksiJp: "（　）の したの ことばを ただしい かたちに なおしなさい。",
  instruksiId: "Pilih bentuk yang tepat untuk mengisi bagian kosong.",
  soal: B_SOAL,
};

const C_SOAL: ExamChoiceQuestion[] = [
  { no: 1, teks: "「８日」の よみかたは どれですか。", romaji: "youka", arti: "tanggal 8", pilihan: { a: "ようか", b: "ようび", c: "はちか", d: "ようにち" }, jawaban: "a", penjelasan: "Tanggal 8 = ようか. ようび adalah akhiran untuk nama hari." },
  { no: 2, teks: "「１０日」の よみかたは どれですか。", romaji: "tooka", arti: "tanggal 10", pilihan: { a: "じゅうか", b: "とおか", c: "とうか", d: "じゅうにち" }, jawaban: "b", penjelasan: "Tanggal 10 = とおか (tidak beraturan)." },
  { no: 3, teks: "「７日」の よみかたは どれですか。", romaji: "nanoka", arti: "tanggal 7", pilihan: { a: "なのか", b: "ななか", c: "しちにち", d: "なのひ" }, jawaban: "a", penjelasan: "Tanggal 7 = なのか (tidak beraturan)." },
  { no: 4, teks: "わたしの （　）は だいがくの がくせいです。", romaji: "watashi no ani wa daigaku no gakusei desu", arti: "Kakak laki-laki saya mahasiswa universitas.", pilihan: { a: "おにいさん", b: "あね", c: "あに", d: "おとうと" }, jawaban: "c", penjelasan: "あに = kakak laki-laki saya sendiri. おにいさん untuk kakak laki-laki orang lain." },
  { no: 5, teks: "この りんごは とても （　）です。", romaji: "kono ringo wa totemo oishii desu", arti: "Apel ini sangat enak.", pilihan: { a: "おいしい", b: "たかい", c: "つめたい", d: "あたらしい" }, jawaban: "a", penjelasan: "おいしい = enak (rasa makanan)." },
];

export const PART_C: ExamChoicePart = {
  id: "C",
  judul: "C. Isi hiragana",
  instruksiJp: "□の なかに ひらがなを ひとつ いれなさい。",
  instruksiId: "Pilih hiragana yang tepat untuk mengisi bagian kosong.",
  soal: C_SOAL,
};

const D_P1 =
  "わたし{1}まいにち あさ ろくじ{2}おきます。かお{3}あらって、あさごはん{4}たべます。それから、がっこう{5}いきます。がっこう{6}にほんご{7}べんきょうします。ひるごはんは しょくどう{8}たべます。ともだち{9}いっしょに たべます。よる うち{10}かえります。";
const D_P2 =
  "わたしの がっこうは えき{11}ちかいです。あさ はちじ{12}じゅぎょうが はじまります。ひる{13}ごじ{14}べんきょうします。せんせい{15}しつもんしました。だれ{16}こたえましたか。これは なん{17}ほん ですか。かばん{18}なかに じしょ{19}えんぴつが あります。わたしは おちゃ{20}のみます。";

const D_SOAL: ExamChoiceQuestion[] = [
  { no: 1, paragraf: 1, teks: D_P1, romaji: "watashi wa mainichi asa rokuji ni okimasu", arti: "Saya bangun jam enam setiap pagi.", pilihan: { a: "は", b: "を", c: "の", d: "で" }, jawaban: "a", penjelasan: "は menandai topik (わたし は)." },
  { no: 2, paragraf: 1, teks: D_P1, romaji: "rokuji ni okimasu", arti: "bangun jam enam.", pilihan: { a: "で", b: "を", c: "へ", d: "に" }, jawaban: "d", penjelasan: "Waktu tertentu memakai に (ろくじ に)." },
  { no: 3, paragraf: 1, teks: D_P1, romaji: "kao o aratte", arti: "mencuci muka.", pilihan: { a: "に", b: "は", c: "を", d: "が" }, jawaban: "c", penjelasan: "Objek langsung memakai を (かお を あらって)." },
  { no: 4, paragraf: 1, teks: D_P1, romaji: "asagohan o tabemasu", arti: "makan sarapan.", pilihan: { a: "へ", b: "を", c: "で", d: "と" }, jawaban: "b", penjelasan: "Objek たべます memakai を (あさごはん を)." },
  { no: 5, paragraf: 1, teks: D_P1, romaji: "gakkou e ikimasu", arti: "pergi ke sekolah.", pilihan: { a: "へ", b: "で", c: "を", d: "と" }, jawaban: "a", penjelasan: "Arah gerakan memakai へ (がっこう へ いきます)." },
  { no: 6, paragraf: 1, teks: D_P1, romaji: "gakkou de nihongo o benkyou shimasu", arti: "di sekolah belajar bahasa Jepang.", pilihan: { a: "に", b: "へ", c: "を", d: "で" }, jawaban: "d", penjelasan: "Tempat kegiatan memakai で (がっこう で べんきょうします)." },
  { no: 7, paragraf: 1, teks: D_P1, romaji: "nihongo o benkyou shimasu", arti: "belajar bahasa Jepang.", pilihan: { a: "に", b: "から", c: "を", d: "が" }, jawaban: "c", penjelasan: "Objek べんきょうします memakai を." },
  { no: 8, paragraf: 1, teks: D_P1, romaji: "shokudou de tabemasu", arti: "makan di kantin.", pilihan: { a: "まで", b: "で", c: "に", d: "を" }, jawaban: "b", penjelasan: "Tempat kegiatan memakai で; に bukan untuk tempat kegiatan." },
  { no: 9, paragraf: 1, teks: D_P1, romaji: "tomodachi to issho ni tabemasu", arti: "makan bersama teman.", pilihan: { a: "と", b: "に", c: "を", d: "へ" }, jawaban: "a", penjelasan: "と = bersama (ともだち と いっしょに)." },
  { no: 10, paragraf: 1, teks: D_P1, romaji: "yoru uchi ni kaerimasu", arti: "malam pulang ke rumah.", pilihan: { a: "を", b: "が", c: "の", d: "に" }, jawaban: "d", penjelasan: "かえります memakai に untuk tujuan (うち に かえります)." },
  { no: 11, paragraf: 2, teks: D_P2, romaji: "watashi no gakkou wa eki kara chikai desu", arti: "Sekolah saya dekat dari stasiun.", pilihan: { a: "で", b: "を", c: "から", d: "まで" }, jawaban: "c", penjelasan: "から = dari (えき から ちかい)." },
  { no: 12, paragraf: 2, teks: D_P2, romaji: "asa hachiji ni jugyou ga hajimarimasu", arti: "Pelajaran dimulai jam delapan pagi.", pilihan: { a: "へ", b: "に", c: "で", d: "を" }, jawaban: "b", penjelasan: "Waktu tertentu memakai に (はちじ に)." },
  { no: 13, paragraf: 2, teks: D_P2, romaji: "hiru kara goji made benkyou shimasu", arti: "Belajar dari siang sampai jam lima.", pilihan: { a: "から", b: "まで", c: "に", d: "で" }, jawaban: "a", penjelasan: "から = dari (awal)." },
  { no: 14, paragraf: 2, teks: D_P2, romaji: "goji made benkyou shimasu", arti: "belajar sampai jam lima.", pilihan: { a: "から", b: "と", c: "を", d: "まで" }, jawaban: "d", penjelasan: "まで = sampai (batas akhir)." },
  { no: 15, paragraf: 2, teks: D_P2, romaji: "sensei ni shitsumon shimashita", arti: "bertanya kepada guru.", pilihan: { a: "で", b: "へ", c: "に", d: "を" }, jawaban: "c", penjelasan: "Penerima perbuatan memakai に (せんせい に しつもんしました)." },
  { no: 16, paragraf: 2, teks: D_P2, romaji: "dare ga kotaemashita ka", arti: "siapa yang menjawab?", pilihan: { a: "に", b: "が", c: "は", d: "を" }, jawaban: "b", penjelasan: "Kata tanya sebagai subjek memakai が (だれ が)." },
  { no: 17, paragraf: 2, teks: D_P2, romaji: "kore wa nan no hon desu ka", arti: "buku apa ini?", pilihan: { a: "の", b: "が", c: "を", d: "に" }, jawaban: "a", penjelasan: "の menghubungkan dua kata benda (なん の ほん)." },
  { no: 18, paragraf: 2, teks: D_P2, romaji: "kaban no naka ni jisho ga arimasu", arti: "di dalam tas ada kamus.", pilihan: { a: "に", b: "を", c: "が", d: "の" }, jawaban: "d", penjelasan: "の = milik / bagian dari (かばん の なか)." },
  { no: 19, paragraf: 2, teks: D_P2, romaji: "jisho to enpitsu ga arimasu", arti: "ada kamus dan pensil.", pilihan: { a: "を", b: "で", c: "と", d: "も" }, jawaban: "c", penjelasan: "と menghubungkan dua benda (じしょ と えんぴつ)." },
  { no: 20, paragraf: 2, teks: D_P2, romaji: "watashi wa ocha mo nomimasu", arti: "saya juga minum teh.", pilihan: { a: "で", b: "も", c: "が", d: "に" }, jawaban: "b", penjelasan: "も = juga, menggantikan を (おちゃ も のみます)." },
];

export const PART_D: ExamChoicePart = {
  id: "D",
  judul: "D. Partikel",
  instruksiJp: "（　）の なかに ひらがなを ひとつ いれなさい。",
  instruksiId: "Pilih partikel yang tepat untuk tiap bagian kosong.",
  soal: D_SOAL,
};

export const PART_E: ExamEssayPart = {
  id: "E",
  judul: "E. Terjemahan",
  instruksiJp: "したの ぶんを にほんごに ほんやくしなさい。",
  instruksiId:
    "Terjemahkan tiap kalimat ke bahasa Jepang (hiragana atau romaji). Setiap kalimat bernilai 6 poin.",
  teksIndonesia:
    "Setiap pagi saya bangun jam enam. Saya makan sarapan di rumah bersama keluarga. Sesudah itu saya pergi ke sekolah dengan sepeda. Di sekolah saya belajar bahasa Jepang. Saya pulang ke rumah jam empat, lalu bermain dengan teman.",
  skorMaks: 30,
  kalimat: [
    {
      no: 1,
      indonesia: "Setiap pagi saya bangun jam enam.",
      model: "まいあさ ろくじに おきます",
      kosakata: [["まいあさ"], ["ろくじ"]],
      partikel: [["に"]],
      bentuk: [["おきます", "おきる"]],
      kataTambahan: ["わたし", "は"],
      skorMaks: 6,
    },
    {
      no: 2,
      indonesia: "Saya makan sarapan di rumah bersama keluarga.",
      model: "うちで かぞくと あさごはんを たべます",
      kosakata: [["うち"], ["かぞく"], ["あさごはん"]],
      partikel: [["で"], ["と"], ["を"]],
      bentuk: [["たべます", "たべる"]],
      kataTambahan: ["わたし", "は", "いっしょ", "いっしょに"],
      skorMaks: 6,
    },
    {
      no: 3,
      indonesia: "Sesudah itu saya pergi ke sekolah dengan sepeda.",
      model: "それから じてんしゃで がっこうへ いきます",
      kosakata: [["それから"], ["じてんしゃ"], ["がっこう"]],
      partikel: [["で"], ["へ", "に"]],
      bentuk: [["いきます", "いく"]],
      kataTambahan: ["わたし", "は"],
      skorMaks: 6,
    },
    {
      no: 4,
      indonesia: "Di sekolah saya belajar bahasa Jepang.",
      model: "がっこうで にほんごを べんきょうします",
      kosakata: [["がっこう"], ["にほんご"]],
      partikel: [["で"], ["を"]],
      bentuk: [["べんきょうします", "べんきょうする"]],
      kataTambahan: ["わたし", "は"],
      skorMaks: 6,
    },
    {
      no: 5,
      indonesia:
        "Saya pulang ke rumah jam empat, lalu bermain dengan teman.",
      model: "よじに うちへ かえって ともだちと あそびます",
      kosakata: [["よじ"], ["うち"], ["ともだち"]],
      partikel: [["に"], ["へ", "に"], ["と"]],
      bentuk: [["かえって", "かえり"], ["あそびます", "あそぶ"]],
      kataTambahan: ["わたし", "は", "それから", "そして"],
      skorMaks: 6,
    },
  ],
};

export const EXAM_PARTS = [PART_A, PART_B, PART_C, PART_D] as const;
export const EXAM_ESSAY = PART_E;
export const FIXED_EXAM: ExamSet = { parts: [...EXAM_PARTS], essay: PART_E };
export const EXAM_TOTAL_MC =
  PART_A.soal.length + PART_B.soal.length + PART_C.soal.length + PART_D.soal.length;
export const EXAM_TOTAL = EXAM_TOTAL_MC + PART_E.skorMaks;
