// Data statis diekstrak dari cheatsheet-n5.html
export const KANA_GRIDS: Record<string, string> = {
  "k1": "あ:a い:i う:u え:e お:o\nか:ka き:ki く:ku け:ke こ:ko\nさ:sa し:shi す:su せ:se そ:so\nた:ta ち:chi つ:tsu て:te と:to\nな:na に:ni ぬ:nu ね:ne の:no\nは:ha ひ:hi ふ:fu へ:he ほ:ho\nま:ma み:mi む:mu め:me も:mo\nや:ya - ゆ:yu - よ:yo\nら:ra り:ri る:ru れ:re ろ:ro\nわ:wa - - - を:o\nん:n - - - -",
  "k2": "が:ga ぎ:gi ぐ:gu げ:ge ご:go\nざ:za じ:ji ず:zu ぜ:ze ぞ:zo\nだ:da ぢ:ji づ:zu で:de ど:do\nば:ba び:bi ぶ:bu べ:be ぼ:bo\nぱ:pa ぴ:pi ぷ:pu ぺ:pe ぽ:po",
  "k3": "きゃ:kya きゅ:kyu きょ:kyo\nしゃ:sha しゅ:shu しょ:sho\nちゃ:cha ちゅ:chu ちょ:cho\nにゃ:nya にゅ:nyu にょ:nyo\nひゃ:hya ひゅ:hyu ひょ:hyo\nみゃ:mya みゅ:myu みょ:myo\nりゃ:rya りゅ:ryu りょ:ryo\nぎゃ:gya ぎゅ:gyu ぎょ:gyo\nじゃ:ja じゅ:ju じょ:jo\nびゃ:bya びゅ:byu びょ:byo\nぴゃ:pya ぴゅ:pyu ぴょ:pyo"
};

export interface TableData {
  head: string;
  rows: string;
}
export const TABLES: Record<string, TableData> = {
  "t1": {
    "head": "Indonesia|Hiragana|Romaji",
    "rows": "Apa|なに / なん|nani / nan\nSiapa|だれ (sopan: どなた)|dare (donata)\nKapan|いつ|itsu\nDi mana|どこ|doko\nKe arah mana / sebelah mana|どちら|dochira\nYang mana (3 pilihan atau lebih)|どれ|dore\n... yang mana (+ kata benda)|どの|dono\nSeperti apa|どんな|donna\nBagaimana|どう|dou\nDengan cara apa|どうやって|douyatte\nMengapa|どうして / なぜ|doushite / naze\nBerapa harganya|いくら|ikura\nBerapa buah|いくつ|ikutsu\nBerapa orang|なんにん|nannin\nBerapa lama / seberapa|どのくらい|dono kurai\nJam berapa|なんじ|nanji\nHari apa|なんようび|nan'youbi\nTanggal berapa|なんにち|nannichi\nBulan apa|なんがつ|nangatsu"
  },
  "t2": {
    "head": "Indonesia|Hiragana|Romaji",
    "rows": "Kemarin lusa|おととい|ototoi\nKemarin|きのう|kinou\nHari ini|きょう|kyou\nBesok|あした|ashita\nLusa|あさって|asatte"
  },
  "t3": {
    "head": "Satuan|Lalu|Ini|Depan",
    "rows": "Minggu|せんしゅう<br>senshuu|こんしゅう<br>konshuu|らいしゅう<br>raishuu\nBulan|せんげつ<br>sengetsu|こんげつ<br>kongetsu|らいげつ<br>raigetsu\nTahun|きょねん<br>kyonen|ことし<br>kotoshi|らいねん<br>rainen"
  },
  "t4": {
    "head": "Bagian hari|Hiragana|Romaji",
    "rows": "Pagi|あさ|asa\nSiang|ひる|hiru\nSore|ゆうがた|yuugata\nMalam|よる / ばん|yoru / ban\nAM (00.00–11.59)|ごぜん|gozen\nPM (12.00–23.59)|ごご|gogo"
  },
  "t5": {
    "head": "×|Satuan|Puluhan|Ratusan|Ribuan",
    "rows": "1|いち|じゅう|ひゃく|せん\n2|に|にじゅう|にひゃく|にせん\n3|さん|さんじゅう|さんびゃく ★|さんぜん ★\n4|よん / し|よんじゅう|よんひゃく|よんせん\n5|ご|ごじゅう|ごひゃく|ごせん\n6|ろく|ろくじゅう|ろっぴゃく ★|ろくせん\n7|なな / しち|ななじゅう|ななひゃく|ななせん\n8|はち|はちじゅう|はっぴゃく ★|はっせん ★\n9|きゅう / く|きゅうじゅう|きゅうひゃく|きゅうせん"
  },
  "t6": {
    "head": "×|Puluh ribuan|Ratus ribuan|Jutaan",
    "rows": "1|いちまん|じゅうまん|ひゃくまん\n2|にまん|にじゅうまん|にひゃくまん\n3|さんまん|さんじゅうまん|さんびゃくまん ★\n4|よんまん|よんじゅうまん|よんひゃくまん\n5|ごまん|ごじゅうまん|ごひゃくまん\n6|ろくまん|ろくじゅうまん|ろっぴゃくまん ★\n7|ななまん|ななじゅうまん|ななひゃくまん\n8|はちまん|はちじゅうまん|はっぴゃくまん ★\n9|きゅうまん|きゅうじゅうまん|きゅうひゃくまん"
  },
  "t7": {
    "head": "Hari|Hiragana",
    "rows": "Senin|げつようび\nSelasa|かようび\nRabu|すいようび\nKamis|もくようび\nJumat|きんようび\nSabtu|どようび\nMinggu|にちようび"
  },
  "t8": {
    "head": "Bulan|Hiragana",
    "rows": "Januari|いちがつ\nFebruari|にがつ\nMaret|さんがつ\nApril|しがつ ★\nMei|ごがつ\nJuni|ろくがつ\nJuli|しちがつ ★\nAgustus|はちがつ\nSeptember|くがつ ★\nOktober|じゅうがつ\nNovember|じゅういちがつ\nDesember|じゅうにがつ"
  },
  "t9": {
    "head": "Tanggal|Hiragana",
    "rows": "1|ついたち\n2|ふつか\n3|みっか\n4|よっか\n5|いつか\n6|むいか\n7|なのか\n8|ようか\n9|ここのか\n10|とおか\n14|じゅうよっか\n19|じゅうくにち\n20|はつか\n24|にじゅうよっか\n29|にじゅうくにち"
  },
  "t10": {
    "head": "Angka|Jam|Menit",
    "rows": "1|いちじ|いっぷん ★\n2|にじ|にふん\n3|さんじ|さんぷん ★\n4|よじ ★|よんぷん ★\n5|ごじ|ごふん\n6|ろくじ|ろっぷん ★\n7|しちじ ★|ななふん\n8|はちじ|はっぷん ★\n9|くじ ★|きゅうふん\n10|じゅうじ|じゅっぷん ★\n11|じゅういちじ|じゅういっぷん ★\n12|じゅうにじ|じゅうにふん"
  },
  "t11": {
    "head": "Indonesia|Hiragana|Romaji",
    "rows": "Di depan|まえ|mae\nDi belakang|うしろ|ushiro\nDi sebelah|となり|tonari\nDi kanan|みぎ|migi\nDi kiri|ひだり|hidari\nDi bawah|した|shita\nDi atas|うえ|ue"
  },
  "t12": {
    "head": "Bentuk|Contoh|Fungsi",
    "rows": "Bentuk kamus (jishokei)|たべる / のむ|Bentuk dasar; juga bentuk biasa untuk \"akan / sekarang\"\nBentuk ます (masukei)|たべます / のみます|Sopan, positif\nBentuk ません / ました|たべません / たべました|Negatif sopan / lampau sopan\nBentuk ない (naikei)|たべない / のまない|Negatif biasa\nBentuk た (takei)|たべた / のんだ|Lampau biasa\nBentuk て (tekei)|たべて / のんで|Untuk ください, ています, dan menyambung kalimat\nBentuk たい (taikei)|たべたい / のみたい|Ingin melakukan...\nBentuk ましょう|たべましょう / のみましょう|Ajakan \"mari...\""
  },
  "t13": {
    "head": "Bentuk|たべる (taberu)|みる (miru)",
    "rows": "ます (masu)|たべます|みます\nない (nai)|たべない|みない\nて (te)|たべて|みて\nた (ta)|たべた|みた\nたい (tai)|たべたい|みたい"
  },
  "t14": {
    "head": "Bentuk|Aturan|Contoh",
    "rows": "ます (masu)|Huruf akhir ke baris い (i)|のむ → のみます\nない (nai)|Huruf akhir ke baris あ (a)|のむ → のまない\nない (nai), akhiran う|う menjadi わ|かう → かわない\nたい (tai)|Huruf akhir ke baris い (i)|のむ → のみたい"
  },
  "t15": {
    "head": "Akhiran kamus|Jadi て / た|Contoh",
    "rows": "う, つ, る|って / った|かう → かって\nう, つ, る|って / った|かえる → かえって\nむ, ぶ, ぬ|んで / んだ|のむ → のんで\nむ, ぶ, ぬ|んで / んだ|あそぶ → あそんで\nく|いて / いた|かく → かいて\nぐ|いで / いだ|およぐ → およいで\nす|して / した|はなす → はなして"
  },
  "t16": {
    "head": "Bentuk|する (suru)|くる (kuru)",
    "rows": "ます (masu)|します|きます\nない (nai)|しない|こない\nて (te)|して|きて\nた (ta)|した|きた\nたい (tai)|したい|きたい"
  },
  "t17": {
    "head": "Waktu|Positif|Negatif",
    "rows": "Sekarang / akan|たべます|たべません\nLampau|たべました|たべません でした"
  },
  "t18": {
    "head": "Waktu|Positif|Negatif",
    "rows": "Sekarang / akan|たべる|たべない\nLampau|たべた|たべなかった"
  },
  "t19": {
    "head": "Kata kerja|Arti|Kelompok",
    "rows": "かく|menulis|I\nよむ|membaca|I\nのむ|minum|I\nきく|mendengar, bertanya|I\nはなす|berbicara|I\nまつ|menunggu|I\nあう|bertemu|I\nかう|membeli|I\nいく|pergi|I\nかえる|pulang|I\nあそぶ|bermain|I\nおよぐ|berenang|I\nはたらく|bekerja|I\nたべる|makan|II\nみる|melihat|II\nねる|tidur|II\nおきる|bangun|II\nあける|membuka|II\nしめる|menutup|II\nおしえる|mengajar|II\nかりる|meminjam|II\nいる|ada (makhluk hidup)|II\nする|melakukan|III\nくる|datang|III"
  },
  "t20": {
    "head": "Bentuk|Sopan|Biasa",
    "rows": "Positif, sekarang|たかい です|たかい\nNegatif, sekarang|たかくない です / たかく ありません|たかくない\nLampau|たかかった です|たかかった\nLampau negatif|たかくなかった です / たかく ありません でした|たかくなかった"
  },
  "t21": {
    "head": "Bentuk|Sopan|Biasa",
    "rows": "Positif, sekarang|しずか です|しずか だ\nNegatif, sekarang|しずか じゃ ありません|しずか じゃ ない\nLampau|しずか でした|しずか だった\nLampau negatif|しずか じゃ ありません でした|しずか じゃ なかった"
  },
  "t22": {
    "head": "Fungsi|い-adjektiva|な-adjektiva",
    "rows": "Menerangkan kata benda|たかい やま|しずか な まち\nMenyambung (bentuk te)|やすくて|しずか で\nMenjadi (なります)|たかく なります|しずか に なります"
  },
  "t23": {
    "head": "Kata sifat|Arti",
    "rows": "おおきい|besar\nちいさい|kecil\nたかい|tinggi, mahal\nひくい|rendah\nやすい|murah\nあたらしい|baru\nふるい|lama (benda)\nいい|baik, bagus\nわるい|buruk\nあつい|panas\nさむい|dingin (cuaca)\nつめたい|dingin (benda)\nあたたかい|hangat\nすずしい|sejuk\nむずかしい|sulit\nやさしい|mudah, baik hati\nおいしい|enak\nたのしい|menyenangkan\nおもしろい|menarik, lucu\nつまらない|membosankan\nながい|panjang\nみじかい|pendek\nはやい|cepat, pagi-pagi\nおそい|lambat, terlambat\nいそがしい|sibuk\nひろい|luas\nせまい|sempit\nあかるい|terang\nくらい|gelap\nおもい|berat\nかるい|ringan\nちかい|dekat\nとおい|jauh\nおおい|banyak\nすくない|sedikit\nほしい|ingin punya\nかわいい|imut\nあかい|merah\nあおい|biru\nしろい|putih\nくろい|hitam\nきいろい|kuning"
  },
  "t24": {
    "head": "Kata sifat|Arti",
    "rows": "きれい|cantik, bersih\nしずか|tenang\nにぎやか|ramai\nゆうめい|terkenal\nげんき|sehat, bersemangat\nしんせつ|ramah, baik hati\nべんり|praktis\nひま|senggang\nすき|suka\nきらい|tidak suka\nじょうず|pandai\nへた|kurang pandai\nたいへん|repot, berat\nだいじょうぶ|tidak apa-apa\nすてき|indah, menawan\nいろいろ|bermacam-macam"
  },
  "t25": {
    "head": "Kata ganti|Arti",
    "rows": "わたし|saya\nぼく|saya (laki-laki, santai)\nわたしたち|kita, kami\nあなた|kamu, Anda\nあなたたち|kalian\nあなたがた|kalian (sopan)\nかれ|dia (laki-laki)\nかのじょ|dia (perempuan)\nあのひと|dia, orang itu\nあのかた|beliau (sopan)\nかれら|mereka\nかのじょたち|mereka (perempuan)"
  },
  "t26": {
    "head": "Kata|Arti",
    "rows": "がっこう|sekolah\nきょうしつ|ruang kelas\nせんせい|guru\nがくせい|murid, mahasiswa\nともだち|teman\nじゅぎょう|pelajaran, kelas\nしゅくだい|pekerjaan rumah\nしけん|ujian\nしつもん|pertanyaan\nもんだい|soal, masalah\nつくえ|meja\nいす|kursi\nこくばん|papan tulis\nえんぴつ|pensil\nじしょ|kamus\nかばん|tas\nにほんご|bahasa Jepang\nえいご|bahasa Inggris\nことば|kata, bahasa\nかんじ|kanji\nひらがな|hiragana\nなまえ|nama\nやすみ|libur, istirahat\nだいがく|universitas"
  },
  "t27": {
    "head": "Kata|Arti",
    "rows": "いえ|rumah (bangunan)\nうち|rumah, rumah saya\nへや|kamar\nだいどころ|dapur\nおふろ|bak mandi, mandi\nおてあらい|toilet\nげんかん|pintu masuk\nにわ|halaman\nまど|jendela\nかぎ|kunci\nでんき|lampu, listrik\nれいぞうこ|kulkas\nでんわ|telepon\nつくえ|meja\nいす|kursi"
  },
  "t28": {
    "head": "Kata|Arti",
    "rows": "こうえん|taman\nき|pohon\nはな|bunga\nくさ|rumput\nいけ|kolam\nやま|gunung\nかわ|sungai\nうみ|laut\nそら|langit\nあめ|hujan\nゆき|salju\nかぜ|angin\nてんき|cuaca\nいぬ|anjing\nねこ|kucing\nとり|burung"
  },
  "t29": {
    "head": "Kata|Arti",
    "rows": "まち|kota\nみち|jalan\nえき|stasiun\nみせ|toko\nぎんこう|bank\nゆうびんきょく|kantor pos\nびょういん|rumah sakit\nくうこう|bandara\nきっさてん|kedai kopi\nしょくどう|rumah makan, kantin\nえいがかん|bioskop\nとしょかん|perpustakaan\nでんしゃ|kereta listrik\nちかてつ|kereta bawah tanah\nくるま|mobil\nじてんしゃ|sepeda\nひこうき|pesawat\nふね|kapal"
  },
  "t30": {
    "head": "Kata|Arti",
    "rows": "ごはん|nasi, makan\nあさごはん|sarapan\nひるごはん|makan siang\nばんごはん|makan malam\nおべんとう|bekal\nたまご|telur\nにく|daging\nさかな|ikan\nやさい|sayuran\nくだもの|buah\nりんご|apel\nみかん|jeruk mikan\nすし|sushi\nみず|air\nおちゃ|teh\nぎゅうにゅう|susu\nおさけ|minuman keras\nたべもの|makanan\nのみもの|minuman"
  },
  "t31": {
    "head": "Kata|Arti",
    "rows": "かぞく|keluarga\nりょうしん|orang tua (saya)\nちち|ayah saya\nはは|ibu saya\nあに|kakak laki-laki saya\nあね|kakak perempuan saya\nおとうと|adik laki-laki saya\nいもうと|adik perempuan saya\nおとうさん|ayah (orang lain / panggilan)\nおかあさん|ibu (orang lain / panggilan)\nおにいさん|kakak laki-laki (orang lain / panggilan)\nおねえさん|kakak perempuan (orang lain / panggilan)\nおじいさん|kakek\nおばあさん|nenek\nおじさん|paman, bapak-bapak\nおばさん|bibi, ibu-ibu\nこども|anak\nおとこのこ|anak laki-laki\nおんなのこ|anak perempuan"
  },
  "t32": {
    "head": "Kata|Arti",
    "rows": "からだ|tubuh\nあたま|kepala\nかお|wajah\nめ|mata\nみみ|telinga\nはな|hidung\nくち|mulut\nは|gigi\nて|tangan\nあし|kaki, tungkai\nおなか|perut"
  },
  "t33": {
    "head": "Kata|Arti",
    "rows": "かばん|tas\nさいふ|dompet\nかさ|payung\nくつ|sepatu\nぼうし|topi\nとけい|jam\nめがね|kacamata\nしんぶん|koran\nざっし|majalah\nてがみ|surat\nしゃしん|foto\nおかね|uang\nふく|pakaian\nくすり|obat"
  },
  "t34": {
    "head": "Kamus|ます|て|Arti",
    "rows": "かく|かきます|かいて|menulis\nよむ|よみます|よんで|membaca\nのむ|のみます|のんで|minum\nきく|ききます|きいて|mendengar, bertanya\nはなす|はなします|はなして|berbicara\nまつ|まちます|まって|menunggu\nあう|あいます|あって|bertemu\nかう|かいます|かって|membeli\nいく|いきます|いって|pergi\nかえる|かえります|かえって|pulang\nあそぶ|あそびます|あそんで|bermain\nおよぐ|およぎます|およいで|berenang\nはたらく|はたらきます|はたらいて|bekerja\nあるく|あるきます|あるいて|berjalan\nはしる|はしります|はしって|berlari\nはいる|はいります|はいって|masuk\nのる|のります|のって|naik (kendaraan)\nとる|とります|とって|mengambil\nつくる|つくります|つくって|membuat\nつかう|つかいます|つかって|memakai\nあらう|あらいます|あらって|mencuci\nならう|ならいます|ならって|belajar (dari guru)\nいう|いいます|いって|berkata\nしる|しります|しって|tahu\nわかる|わかります|わかって|mengerti\nすむ|すみます|すんで|tinggal\nかかる|かかります|かかって|memerlukan (waktu / biaya)\nおわる|おわります|おわって|selesai\nもつ|もちます|もって|memegang, membawa\nある|あります|あって|ada (benda)"
  },
  "t35": {
    "head": "Kamus|ます|て|Arti",
    "rows": "たべる|たべます|たべて|makan\nみる|みます|みて|melihat\nねる|ねます|ねて|tidur\nおきる|おきます|おきて|bangun\nでる|でます|でて|keluar\nあける|あけます|あけて|membuka\nしめる|しめます|しめて|menutup\nおしえる|おしえます|おしえて|mengajar, memberi tahu\nかりる|かります|かりて|meminjam\nいる|います|いて|ada (makhluk hidup)\nあげる|あげます|あげて|memberi\nおぼえる|おぼえます|おぼえて|mengingat, menghafal\nあびる|あびます|あびて|mandi (shower)\nきる|きます|きて|memakai (pakaian atas)\nおりる|おります|おりて|turun (dari kendaraan)\nつける|つけます|つけて|menyalakan\nできる|できます|できて|bisa"
  },
  "t36": {
    "head": "Kamus|ます|て|Arti",
    "rows": "する|します|して|melakukan\nくる|きます|きて|datang\nべんきょう する|べんきょう します|べんきょう して|belajar\nさんぽ する|さんぽ します|さんぽ して|berjalan-jalan"
  }
};

export const RAW_TABLES: Record<string, string> = {
  "s1": "<div class=\"scroll\"><table><thead><tr><th>Contoh penulisan</th><th>Arti</th></tr></thead><tbody><tr><td>きのう は あめ でした。<br><small class=\"note\">kinou wa ame deshita</small></td><td>Kemarin hujan.</td></tr><tr><td>きょう は いそがしい です。<br><small class=\"note\">kyou wa isogashii desu</small></td><td>Hari ini sibuk.</td></tr><tr><td>あした がっこう へ いきます。<br><small class=\"note\">ashita gakkou e ikimasu</small></td><td>Besok pergi ke sekolah.</td></tr><tr><td>らいしゅう にほん へ いきます。<br><small class=\"note\">raishuu nihon e ikimasu</small></td><td>Minggu depan pergi ke Jepang.</td></tr><tr><td>まいあさ ろくじ に おきます。<br><small class=\"note\">maiasa rokuji ni okimasu</small></td><td>Setiap pagi bangun jam 6.</td></tr></tbody></table></div>",
  "s2": "<div class=\"scroll\"><table><thead><tr><th>Contoh penulisan</th><th>Arti</th></tr></thead><tbody><tr><td>きょう は もくようび です。<br><small class=\"note\">kyou wa mokuyoubi desu</small></td><td>Hari ini Kamis.</td></tr><tr><td>きのう は すいようび でした。<br><small class=\"note\">kinou wa suiyoubi deshita</small></td><td>Kemarin Rabu.</td></tr><tr><td>にちようび に えいが を みます。<br><small class=\"note\">nichiyoubi ni eiga o mimasu</small></td><td>Hari Minggu menonton film.</td></tr><tr><td>にせんにじゅうろくねん じゅうにがつ みっか もくようび<br><small class=\"note\">nisen nijuuroku nen juunigatsu mikka mokuyoubi</small></td><td>Kamis, 3 Desember 2026</td></tr></tbody></table></div>",
  "s3": "<div class=\"scroll\"><table><thead><tr><th>Contoh penulisan</th><th>Arti</th></tr></thead><tbody><tr><td>いま なんじ ですか。<br><small class=\"note\">ima nanji desu ka</small></td><td>Sekarang jam berapa?</td></tr><tr><td>くじ じゅっぷん です。<br><small class=\"note\">kuji juppun desu</small></td><td>Jam 9 lewat 10 menit.</td></tr><tr><td>ごご ろくじ よんぷん です。<br><small class=\"note\">gogo rokuji yonpun desu</small></td><td>Jam 18.04.</td></tr><tr><td>げつようび の ごぜん はちじ はん に あいます。<br><small class=\"note\">getsuyoubi no gozen hachiji han ni aimasu</small></td><td>Bertemu hari Senin jam 08.30 pagi.</td></tr></tbody></table></div>",
  "s4": "<div class=\"scroll\"><table><thead><tr><th>Kalimat</th></tr></thead><tbody><tr><td>わたしは がくせいです。<br><small class=\"note\">watashi wa gakusei desu — Saya mahasiswa.</small></td></tr><tr><td>かれは せんせいです。<br><small class=\"note\">kare wa sensei desu — Dia (laki-laki) adalah guru.</small></td></tr><tr><td>あのひとは だれですか。<br><small class=\"note\">ano hito wa dare desu ka — Dia (orang itu) siapa?</small></td></tr><tr><td>たなかさんは いしゃです。<br><small class=\"note\">tanaka-san wa isha desu — Pak/Bu Tanaka adalah dokter.</small></td></tr></tbody></table></div>",
  "s5": "<div class=\"scroll\"><table><thead><tr><th>Partikel</th><th>Fungsi</th><th>Contoh</th></tr></thead><tbody><tr><td><strong>は</strong> (wa)</td><td>penanda topik: \"mengenai ...\" (ditulis は, dibaca wa)</td><td>わたしは がくせいです。<br><small class=\"note\">watashi wa gakusei desu — Saya mahasiswa.</small></td></tr><tr><td><strong>が</strong> (ga)</td><td>penanda subjek. Dipakai dengan あります / います, すき, ほしい, dan kata tanya sebagai subjek</td><td>だれが きましたか。<br><small class=\"note\">dare ga kimashita ka — Siapa yang datang?</small><br>ねこが すきです。<br><small class=\"note\">neko ga suki desu — Saya suka kucing.</small></td></tr><tr><td><strong>の</strong> (no)</td><td>kepemilikan, atau menghubungkan dua kata benda (\"milik / dari\")</td><td>わたしの ほん<br><small class=\"note\">watashi no hon — Buku saya.</small><br>にほんごの ほん<br><small class=\"note\">nihongo no hon — Buku bahasa Jepang.</small><br>これは わたしのです。<br><small class=\"note\">kore wa watashi no desu — Ini milik saya.</small></td></tr><tr><td><strong>を</strong> (o)</td><td>objek langsung (ditulis を, dibaca o)</td><td>ごはんを たべます。<br><small class=\"note\">gohan o tabemasu — Makan nasi.</small></td></tr><tr><td><strong>に</strong> (ni)<br>waktu</td><td>waktu tertentu</td><td>しちじに おきます。<br><small class=\"note\">shichiji ni okimasu — Bangun jam 7.</small></td></tr><tr><td><strong>に</strong> (ni)<br>tujuan</td><td>tujuan gerakan</td><td>がっこうに いきます。<br><small class=\"note\">gakkou ni ikimasu — Pergi ke sekolah.</small></td></tr><tr><td><strong>に</strong> (ni)<br>keberadaan</td><td>tempat benda / makhluk hidup berada (bersama あります / います)</td><td>ここに ほんが あります。<br><small class=\"note\">koko ni hon ga arimasu — Di sini ada buku.</small></td></tr><tr><td><strong>に</strong> (ni)<br>penerima</td><td>penerima atau sasaran perbuatan</td><td>ともだちに てがみを かきます。<br><small class=\"note\">tomodachi ni tegami o kakimasu — Menulis surat kepada teman.</small></td></tr><tr><td><strong>も</strong> (mo)</td><td>\"juga\"; menggantikan は, が, atau を</td><td>わたしも がくせいです。<br><small class=\"note\">watashi mo gakusei desu — Saya juga mahasiswa.</small><br>ほんも かいました。<br><small class=\"note\">hon mo kaimashita — Juga membeli buku.</small></td></tr><tr><td><strong>も</strong> (mo)<br>negatif</td><td>kata tanya + も + bentuk negatif: \"tidak ... apa pun / siapa pun\"</td><td>なにも たべません。<br><small class=\"note\">nani mo tabemasen — Tidak makan apa pun.</small><br>だれも いません。<br><small class=\"note\">dare mo imasen — Tidak ada siapa pun.</small></td></tr></tbody></table></div>",
  "s6": "<div class=\"scroll\"><table><thead><tr><th>Pola</th><th>Contoh</th></tr></thead><tbody><tr><td><strong>Tempat に Benda が あります</strong><br>(ni ... ga arimasu)<br>di (tempat) ada (benda)</td><td>つくえの うえに ほんが あります。<br><small class=\"note\">tsukue no ue ni hon ga arimasu — Di atas meja ada buku.</small></td></tr><tr><td><strong>Tempat に Orang / hewan が います</strong><br>(ni ... ga imasu)<br>di (tempat) ada (orang / hewan)</td><td>へやに ねこが います。<br><small class=\"note\">heya ni neko ga imasu — Di kamar ada kucing.</small></td></tr><tr><td><strong>Benda は Tempat に あります</strong><br>(wa ... ni arimasu)<br>(benda) berada di (tempat)</td><td>ほんは つくえの うえに あります。<br><small class=\"note\">hon wa tsukue no ue ni arimasu — Bukunya ada di atas meja.</small></td></tr><tr><td><strong>Orang は Tempat に います</strong><br>(wa ... ni imasu)<br>(orang) berada di (tempat)</td><td>たなかさんは へやに います。<br><small class=\"note\">tanaka-san wa heya ni imasu — Pak Tanaka ada di kamar.</small></td></tr><tr><td><strong>Bertanya benda / orang</strong></td><td>なにが ありますか。<br><small class=\"note\">nani ga arimasu ka — Ada apa?</small><br>だれが いますか。<br><small class=\"note\">dare ga imasu ka — Siapa yang ada?</small></td></tr><tr><td><strong>Bertanya tempat</strong></td><td>ほんは どこに ありますか。<br><small class=\"note\">hon wa doko ni arimasu ka — Bukunya di mana?</small></td></tr><tr><td><strong>Negatif</strong><br>(arimasen / imasen)</td><td>ここに ほんは ありません。<br><small class=\"note\">koko ni hon wa arimasen — Di sini tidak ada buku.</small><br>へやに だれも いません。<br><small class=\"note\">heya ni dare mo imasen — Di kamar tidak ada siapa pun.</small></td></tr></tbody></table></div>",
  "s7": "<div class=\"scroll\"><table><thead><tr><th>Partikel</th><th>Fungsi</th><th>Contoh</th></tr></thead><tbody><tr><td><strong>を</strong> (o)</td><td>objek</td><td>みずを のみます。<br><small class=\"note\">mizu o nomimasu — Minum air.</small></td></tr><tr><td><strong>に</strong> (ni)</td><td>waktu, tujuan, tempat keberadaan</td><td>しちじに おきます。<br><small class=\"note\">shichiji ni okimasu — Bangun jam 7.</small></td></tr><tr><td><strong>へ</strong> (e)</td><td>arah</td><td>がっこうへ いきます。<br><small class=\"note\">gakkou e ikimasu — Pergi ke sekolah.</small></td></tr><tr><td><strong>で</strong> (de)</td><td>tempat kegiatan, alat</td><td>うちで たべます。<br><small class=\"note\">uchi de tabemasu — Makan di rumah.</small><br>はしで たべます。<br><small class=\"note\">hashi de tabemasu — Makan dengan sumpit.</small></td></tr><tr><td><strong>と</strong> (to)</td><td>bersama</td><td>ともだちと いきます。<br><small class=\"note\">tomodachi to ikimasu — Pergi bersama teman.</small></td></tr></tbody></table></div>",
  "s8": "<div class=\"scroll\"><table><thead><tr><th>Pola</th><th>Contoh</th></tr></thead><tbody><tr><td><strong>~ませんか</strong> (~masen ka)<br>ajakan sopan</td><td>いっしょに いきませんか。<br><small class=\"note\">issho ni ikimasen ka — Maukah pergi bersama?</small></td></tr><tr><td><strong>~ましょう</strong> (~mashou)<br>mari...</td><td>いきましょう。<br><small class=\"note\">ikimashou — Mari pergi.</small></td></tr><tr><td><strong>~たいです</strong> (~tai desu)<br>ingin</td><td>すしが たべたいです。<br><small class=\"note\">sushi ga tabetai desu — Saya ingin makan sushi.</small></td></tr><tr><td><strong>~に いきます</strong> (~ni ikimasu)<br>pergi untuk...</td><td>かいものに いきます。<br><small class=\"note\">kaimono ni ikimasu — Pergi berbelanja.</small></td></tr><tr><td><strong>~てください</strong> (~te kudasai)<br>tolong...</td><td>ここに かいてください。<br><small class=\"note\">koko ni kaite kudasai — Tolong tulis di sini.</small></td></tr><tr><td><strong>~ないでください</strong> (~naide kudasai)<br>tolong jangan...</td><td>ここで たばこを すわないでください。<br><small class=\"note\">koko de tabako o suwanaide kudasai — Tolong jangan merokok di sini.</small></td></tr><tr><td><strong>~ています</strong> (~te imasu)<br>sedang...</td><td>いま ごはんを たべています。<br><small class=\"note\">ima gohan o tabete imasu — Sekarang sedang makan.</small></td></tr><tr><td><strong>~てもいいです</strong> (~te mo ii desu)<br>boleh...</td><td>ここで たべても いいです。<br><small class=\"note\">koko de tabete mo ii desu — Boleh makan di sini.</small></td></tr><tr><td><strong>~てはいけません</strong> (~te wa ikemasen)<br>tidak boleh...</td><td>ここで あそんでは いけません。<br><small class=\"note\">koko de asonde wa ikemasen — Tidak boleh bermain di sini.</small></td></tr><tr><td><strong>~があります / います</strong> (~ga arimasu / imasu)<br>ada (benda / makhluk hidup)</td><td>にわに ねこが います。<br><small class=\"note\">niwa ni neko ga imasu — Ada kucing di halaman.</small></td></tr></tbody></table></div>",
  "s9": "<div class=\"scroll\"><table><thead><tr><th>Pola</th><th>Contoh</th></tr></thead><tbody><tr><td><strong>~くなかったです</strong> (~kunakatta desu)<br>tidak ... (lampau)</td><td>きのうは あつくなかったです。<br><small class=\"note\">kinou wa atsukunakatta desu — Kemarin tidak panas.</small></td></tr><tr><td><strong>~くて、~</strong> (~kute, ~)<br>... dan ...</td><td>やすくて おいしいです。<br><small class=\"note\">yasukute oishii desu — Murah dan enak.</small></td></tr><tr><td><strong>~でした</strong> (~deshita)<br>な-adjektiva lampau</td><td>ここは にぎやかでした。<br><small class=\"note\">koko wa nigiyaka deshita — Dulu di sini ramai.</small></td></tr><tr><td><strong>~は ~より ~です</strong> (~wa ~yori ~desu)<br>lebih ... dari</td><td>とうきょうは おおさかより おおきいです。<br><small class=\"note\">toukyou wa oosaka yori ookii desu — Tokyo lebih besar dari Osaka.</small></td></tr><tr><td><strong>~が いちばん ~です</strong> (~ga ichiban ~desu)<br>paling ...</td><td>くだもので りんごが いちばん すきです。<br><small class=\"note\">kudamono de ringo ga ichiban suki desu — Di antara buah, apel yang paling saya suka.</small></td></tr><tr><td><strong>~が すき / きらい / じょうず / へた です</strong><br>(~ga suki / kirai / jouzu / heta desu)</td><td>わたしは すしが すきです。<br><small class=\"note\">watashi wa sushi ga suki desu — Saya suka sushi.</small></td></tr><tr><td><strong>~が ほしいです</strong> (~ga hoshii desu)<br>ingin punya</td><td>くるまが ほしいです。<br><small class=\"note\">kuruma ga hoshii desu — Saya ingin punya mobil.</small></td></tr><tr><td><strong>どんな ~ですか</strong> (donna ~desu ka)<br>seperti apa</td><td>どんな ひとですか。<br><small class=\"note\">donna hito desu ka — Orangnya seperti apa?</small><br>しんせつな ひとです。<br><small class=\"note\">shinsetsu na hito desu — Orang yang ramah.</small></td></tr></tbody></table></div>"
};
