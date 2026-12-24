import ContohUjian from "@/components/ContohUjian";
import KanaGrid from "@/components/KanaGrid";
import Latihan from "@/components/Latihan";
import Sidebar from "@/components/Sidebar";
import Table, { RawTable } from "@/components/Table";

export default function Home() {
  return (
    <>
      <Sidebar />
      <main>
        <h1>Cheat Sheet N5 Jepang</h1>
        <p className="lead">
          Semua kata dilengkapi romaji dan arti dalam bahasa Indonesia, ditambah
          tab Latihan untuk menguji huruf, kosakata, dan soal AI.
        </p>
        <div className="hero" aria-hidden="true">
          <div>ひ<small>hi</small></div>
          <div>ら<small>ra</small></div>
          <div>が<small>ga</small></div>
          <div>な<small>na</small></div>
        </div>

        <section id="huruf">
          <h2>Huruf hiragana</h2>
          <h3>Dasar (gojuon)</h3>
          <KanaGrid id="k1" />
          <h3>Dakuon dan handakuon</h3>
          <KanaGrid id="k2" />
          <h3>Gabungan (yoon)</h3>
          <KanaGrid id="k3" />
          <p className="note">
            っ kecil menggandakan konsonan berikutnya (きって = kitte). Vokal
            panjang ditulis dengan tambahan vokal (おかあさん, がっこう). Partikel
            は dibaca &quot;wa&quot;, へ dibaca &quot;e&quot;, を dibaca &quot;o&quot;.
          </p>
        </section>

        <section id="tanya">
          <h2>Kata tanya</h2>
          <Table id="t1" />
        </section>

        <section id="waktu">
          <h2>Keterangan waktu</h2>
          <Table id="t2" />
          <Table id="t3" />
          <Table id="t4" />
          <h3>Contoh kalimat waktu</h3>
          <RawTable id="s1" />
        </section>

        <section id="angka">
          <h2>Angka</h2>
          <p>0 = ぜろ / れい (zero / rei). Tanda ★ berarti bunyinya berubah.</p>
          <Table id="t5" />
          <Table id="t6" />
          <p className="note">
            まん = 10.000. Contoh: 3.645 = さんぜんろっぴゃくよんじゅうご (sanzen
            roppyaku yonjuugo); 250.000 = にじゅうごまん (nijuugoman).
          </p>
        </section>

        <section id="kalender">
          <h2>Hari, bulan, tanggal</h2>
          <Table id="t7" />
          <Table id="t8" />
          <Table id="t9" />
          <p className="note">
            Tanggal lain: angka + にち (15 = じゅうごにち, juugonichi). 17 =
            じゅうしちにち (juushichinichi), 27 = にじゅうしちにち
            (nijuushichinichi).
          </p>
          <h3>Contoh hari dan tanggal</h3>
          <RawTable id="s2" />
        </section>

        <section id="jam">
          <h2>Jam dan menit</h2>
          <Table id="t10" />
          <p className="note">
            ごぜん = AM, ごご = PM, はん = setengah. 07.30 pagi = ごぜん しちじ はん
            (gozen shichiji han).
          </p>
          <h3>Contoh jam</h3>
          <RawTable id="s3" />
        </section>

        <section id="posisi">
          <h2>Posisi</h2>
          <Table id="t11" />
          <p className="note">
            Pola: benda + の + posisi + に. つくえ の うえ に ほん が あります =
            Ada buku di atas meja.
          </p>
        </section>

        <section id="partikel">
          <h2>Partikel dan kata ganti</h2>
          <h3>Kata ganti orang</h3>
          <Table id="t25" />
          <p className="note">
            Orang Jepang jarang memakai あなた (anata) untuk menyapa; biasanya
            nama + さん (san), misalnya たなかさん (tanaka-san). Kata ganti juga
            sering dihilangkan kalau sudah jelas.
          </p>
          <p className="note">
            たち (tachi) menunjukkan jamak: わたし → わたしたち, かれ → かれら
            (karera). がた (gata) adalah jamak yang lebih sopan. Untuk &quot;kita&quot;
            dan &quot;kami&quot; dipakai satu kata yang sama: わたしたち.
          </p>
          <p className="note">
            かれ (kare) dan かのじょ (kanojo) juga bisa berarti pacar (laki-laki /
            perempuan).
          </p>
          <h3>Contoh</h3>
          <RawTable id="s4" />
          <h3>Partikel utama</h3>
          <RawTable id="s5" />
          <p className="note">
            Perbedaan は dan が: は menandai topik (hal yang sedang dibicarakan),
            sedangkan が menandai subjek yang menjadi jawaban atau informasi baru.
            だれが きましたか。(dare ga kimashita ka, siapa yang datang?) → たなかさんが
            きました。(tanaka-san ga kimashita, Tanaka yang datang).
          </p>
          <p className="note">
            Partikel で (de), へ (e), dan と (to) ada di bagian Kata kerja.
          </p>
          <h3>Pola あります / います (ada)</h3>
          <RawTable id="s6" />
          <p className="note">
            あります (arimasu) untuk benda tak bergerak (meja, buku, pohon), います
            (imasu) untuk orang dan hewan. Urutan yang benar: <strong>に</strong>{" "}
            lebih dulu, lalu <strong>が</strong> (Tempat に Benda が あります), atau{" "}
            <strong>は</strong> lebih dulu, lalu <strong>に</strong> (Benda は Tempat
            に あります). Gunakan が untuk memberi tahu apa yang ada, dan は kalau
            bendanya sudah diketahui dan yang ditanyakan tempatnya.
          </p>
        </section>

        <section id="kerja">
          <h2>Kata kerja</h2>
          <h3>Nama bentuk</h3>
          <Table id="t12" />
          <h3>Kelompok II (ichidan)</h3>
          <p className="note">Buang る, lalu tambahkan akhiran.</p>
          <Table id="t13" />
          <h3>Kelompok I (godan)</h3>
          <p className="note">Huruf terakhir bergeser menurut barisnya.</p>
          <Table id="t14" />
          <Table id="t15" />
          <p className="note">
            Pengecualian: いく (iku) menjadi いって (itte) / いった (itta).
            Akhiran う pada bentuk ない menjadi わ: かう → かわない (kawanai).
          </p>
          <p className="note">
            Kata berakhiran る yang tampak seperti kelompok II tetapi termasuk
            kelompok I: かえる (kaeru, pulang), はいる (hairu, masuk), はしる
            (hashiru, berlari), しる (shiru, tahu). Contoh: かえります (kaerimasu),
            かえって (kaette).
          </p>
          <h3>Kelompok III (tak beraturan)</h3>
          <Table id="t16" />
          <p className="note">
            Kata benda + する juga termasuk sini: べんきょうする (benkyou suru),
            さんぽする (sanpo suru).
          </p>
          <h3>Bentuk sopan</h3>
          <Table id="t17" />
          <h3>Bentuk biasa</h3>
          <Table id="t18" />
          <h3>Contoh kata kerja per kelompok</h3>
          <Table id="t19" />
          <h3>Partikel yang dipakai dengan kata kerja</h3>
          <RawTable id="s7" />
          <h3>Pola kalimat dengan kata kerja</h3>
          <RawTable id="s8" />
        </section>

        <section id="sifat">
          <h2>Kata sifat</h2>
          <p className="note">
            Ada dua jenis: い-adjektiva (berakhir い, langsung diikuti kata benda)
            dan な-adjektiva (memakai な sebelum kata benda).
          </p>
          <h3>い-adjektiva: たかい (takai, mahal / tinggi)</h3>
          <Table id="t20" />
          <p className="note">
            Pengecualian: いい (ii, baik) tidak beraturan. Negatif よくない
            (yokunai), lampau よかった (yokatta), menyambung よくて (yokute).
          </p>
          <h3>な-adjektiva: しずか (shizuka, tenang)</h3>
          <Table id="t21" />
          <p className="note">
            じゃ (ja) dalam bentuk negatif bisa diganti では (dewa) untuk gaya
            lebih formal: しずかでは ありません (shizuka dewa arimasen).
          </p>
          <p className="note">
            Hati-hati: きれい (kirei), ゆうめい (yuumei), dan きらい (kirai)
            berakhir い tetapi termasuk な-adjektiva: きれいな はな (kirei na hana,
            bunga cantik).
          </p>
          <h3>Fungsi lain</h3>
          <Table id="t22" />
          <p className="note">
            い-adjektiva: い (i) → くて (kute) untuk menyambung, い → く (ku) untuk
            &quot;menjadi&quot;. な-adjektiva: tambah で (de) untuk menyambung, に (ni)
            untuk &quot;menjadi&quot;.
          </p>
          <h3>Daftar い-adjektiva N5</h3>
          <Table id="t23" />
          <h3>Daftar な-adjektiva N5</h3>
          <Table id="t24" />
          <h3>Pola kalimat dengan kata sifat</h3>
          <RawTable id="s9" />
        </section>

        <section id="benda">
          <h2>Kosakata kata benda</h2>
          <p className="note">
            Kata serapan seperti テレビ, ノート, dan トイレ memakai katakana
            sehingga tidak masuk daftar hiragana ini.
          </p>
          <h3>Sekolah (がっこう)</h3>
          <Table id="t26" />
          <h3>Rumah (うち)</h3>
          <Table id="t27" />
          <h3>Taman dan alam (こうえん)</h3>
          <Table id="t28" />
          <h3>Kota dan tempat umum (まち)</h3>
          <Table id="t29" />
          <h3>Makanan dan minuman (たべもの・のみもの)</h3>
          <Table id="t30" />
          <h3>Keluarga (かぞく)</h3>
          <Table id="t31" />
          <h3>Tubuh (からだ)</h3>
          <Table id="t32" />
          <h3>Barang sehari-hari</h3>
          <Table id="t33" />
        </section>

        <section id="verbsering">
          <h2>Kata kerja yang sering muncul</h2>
          <p className="note">
            Tiap kata kerja ditampilkan dalam bentuk kamus, bentuk ます, dan bentuk
            て. Perhatikan かえる, はいる, はしる, dan しる: berakhiran る tetapi
            termasuk kelompok I.
          </p>
          <h3>Kelompok I (godan)</h3>
          <Table id="t34" />
          <h3>Kelompok II (ichidan)</h3>
          <Table id="t35" />
          <h3>Kelompok III (tak beraturan)</h3>
          <Table id="t36" />
        </section>

        <Latihan />
        <ContohUjian />
      </main>
    </>
  );
}
