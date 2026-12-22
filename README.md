# Fabwina – ERP Verisiyle Çalışan Fabrika Dijital İkizi

Fabrika yöneticisi ERP verisini 3D fabrika üzerinde görür, **yalnızca ilgilenmesi gereken konularla**
uğraşır ve kararlarının etkisini önceden dener. Temel kurulum sensör istemez: stok, rota (operasyon süreleri),
reçete, iş emri, tedarikçi ve bakım planı yeter. `sensor.csv` gelirse titreşim, sıcaklık ve akım sapması
arıza olmadan görünür.

```bash
npm install
npm run dev      # http://localhost:5173
```

Demo saati hızlandırılmıştır (1 sn = 1 dk; sağ üstteki ⏩ ile 10× / 60×). Sağ üstteki **▶ Sunum modu** tüm özellikleri sırayla gezdirir.

## Departmanlar arası koordinasyon (ana odak)

Amaç: "Satış 3.000 sattı, arıza yüzünden 1.000 üretildi, diğer müşteriler de kaydı" türü kopuklukları
olmadan önce yakalamak ve olunca herkesin aynı anda doğru işi yapmasını sağlamak.

| Parça | Ne yapar |
|---|---|
| **Satış: söz vermeden önce kontrol** (Satış sekmesi) | Müşteri, ürün, miktar, termin → kapasite (rota süreleri + mevcut iş emirleri), makinelerin arıza geçmişi (rota çalışırlığı + arıza tamponu), eksik malzemelerin tedarikçiden gerçek geliş süresi birlikte hesaplanır. Sonuç: "söz verilebilir / riskli / verilemez", termine güvenle kaç adet yetişeceği ve seçenekler: güvenli tarih, kısmi teslim, öncelik (etkilenen müşterilerle). Onaylanınca iş emri ERP'ye girer, Üretim, Satınalma, Depo, Sevkiyat ve gerekirse Bakım'a kendi görevi gider |
| **Etki zinciri** | Bir sorun olunca kök neden bulunur ("bu sorun olmasaydı" karşı senaryolarıyla: arıza / malzeme / sıralama / kapasite). Zincir: arıza → kayıp üretim → "60 adet yerine 22 adet yetişir" → diğer müşteriler → sevkiyat → ₺. "Kim ne yapacak?" listesi departman başına tek tık görev içerir |
| **Öngörü** | Henüz olmamış riskler: yedek parçası olmayan, sık arızalanan makine ("arızalanırsa 12 gün durur"), tamponu tek bir arızadan kısa siparişler ve sensör sapması (titreşim/sıcaklık/akım) |
| **Bilgi gecikmesi** | Arıza olunca her departmanın ne zaman haberdar olduğu, kritik işin geç başlamasının tahmini ₺ maliyeti |
| **Yönetici paneli (demo)** | Demo doğrudan yönetici (patron) panelinde açılır; hesap ya da departman seçtirilmez. Yönetici diğer departmanların bildirimlerini almaz: departmanlar kendi uyarılarını üstlenir, yalnızca üstlenilmeyen uyarılar ("Yanıtsız uyarı") ve yapılmayan görevler yönetime gelir. Hesap seçimine dönmek için `src/main.js` içinde `DEMO_MANAGER = false` |
| **Mesaj + üstlenme + eskalasyon** | Olay ve öngörüler ilgili departmana otomatik iletilir; departman "Üstlendim" der. Belirli süre (`yanitsiz_uyari_dk`, varsayılan 90 dk) içinde üstlenilmezse yönetime "İletişim kopukluğu" düşer |

Ek veri: `musteri.csv` (öncelik A/B/C, satış temsilcisi), `ariza_gecmisi.csv` (ERP bakım modülü arıza kayıtları), `fabrika.json → departmanlar`.

## Özellikler

| Özellik | Ne gösterir | Veri |
|---|---|---|
| **Yapılacaklar** | Termin riski, malzeme darboğazı, hat duruşu, bakım–yedek parça, stok politikası, depo düzeni, bağlı sermaye; her birinde tek tık çözüm | Hepsi |
| **Ne olursa?** | Makineye tıkla → "1 saat / 4 saat / 1 gün durursa" → geciken siparişler + ₺ etki (duruş maliyeti, sözleşme cezası, telafi edilemeyen kapasite) | Rota, iş emri, ürün fiyatı |
| **Yatırım (sanal yerleştirme)** | Yeni makine 3D'de yerine konur; darboğazın nereye kaydığı, kapasite, enerji, geri ödeme yan yana. Yanlış yatırım (darboğaz olmayan istasyon) da görünür | Rota süreleri, talep tahmini, fabrika.json adayları |
| **Zaman kaydırıcı** | 7 gün geri (stok hareketleri, duruş kayıtları) – 30 gün ileri (açık iş emirleri + aylık talep). ERP min. stoklarıyla kaç malzemenin biteceği vs. önerilen sipariş noktaları | Stok, reçete, tedarikçi süresi, talep |
| **Sipariş zamanı (tedarikçi geçmişi)** | "Motor 3,3 gün sonra lazım; Anadolu Elektrik son 8 siparişte ortalama 3,1 günde getirdi → şimdi sipariş ver". Ana tedarikçi yetişmiyorsa ya da sık gecikiyorsa alternatif önerilir. Satınalma panelinde sipariş takvimi ve tedarikçi karnesi (gerçek ↔ söz verilen süre). Gelen her teslimat ortalamayı günceller | satinalma_gecmisi.csv + stok + reçete + talep |
| **Arıza ↔ depo** | Arızada/bakımda gereken yedek parça depoda mı, yoksa kaç saatte gelir; bakımı ürün değişim ayarına denk getirip ek duruşu sıfırlama | bakim.csv + stok |
| **Fabrika şablonu** | Metal ve gıda fabrikası; bölümler, makineler, ürünler, malzemeler klasörden okunur, kod değişmez | `public/data/<şablon>/` |
| **Ürün akışı ve izlenebilirlik** | Alt bardaki *Ürün akışı*: mal kabul → depo → hat → çıkan → sevk şeridi; hattaki her ürünün seri no'su (IE-24081-023) istasyon bazında, 3D'de makinelerin üstünde etiket; sipariş başına bitti / hatta / başlamadı. Seri no'ya tıklayınca **ürün pasaportu**: geçtiği istasyonlar, giriş-çıkış saati, operatör, kullanılan malzemenin raf gözü + satınalma partisi + tedarikçi, hat durduğunda nerede ve neden kaç dk beklediği. Asistana "IE-24081-026 nerede?" diye sorulabilir | İş emri tamamlanan adedi + rota + reçete + satınalma geçmişi (`src/flow.js`) |
| **Soru-cevap** | "Kaynak Robotu 1 4 saat durursa?", "yatırım yapsak?", "boş kapasite var mı?" | Hepsi |

## Veri (şablon klasörü)

`public/data/metal/` ve `public/data/gida/`:
`fabrika.json` (ad, sektör, bölüm adları, ayar süresi, hat saatlik maliyeti, yatırım adayları) +
`stok.csv`, `tedarikci.csv`, `urun.csv`, `rota.csv`, `recete.csv`, `is_emri.csv`, `makine.csv`, `bakim.csv`, `satinalma_gecmisi.csv`, `musteri.csv`, `ariza_gecmisi.csv`, isteğe bağlı `sensor.csv` + `sensor_esik.csv`
(ERP rapor formatı: `;` ayraçlı, virgül ondalık). Uygulamada **Veri kaynağı** bölümünden şablon
seçilir veya kendi CSV'lerin yüklenir. Yeni sektör = yeni klasör (+ gerekirse yeni makine 3D tipi).

## Dosyalar

```
src/erp.js      → Şablon + CSV yükleme, hat simülasyonu, sensör okuma, ERP eylemleri
src/planner.js  → Plan simülasyonu, ne olursa, yatırım, zaman çizelgesi, bakım/parça, soru-cevap
src/lag.js      → Arıza sonrası bilgi gecikmesi ve tahmini maliyeti
src/world.js    → Three.js sahnesi (dinamik hat, makine modelleri, hayalet makine, zaman görünümü)
src/flow.js     → Ürün akışı, seri no ve ürün pasaportu
src/main.js     → Arayüz ve sunum modu
```

Sunum akışı: [DEMO-SENARYOSU.md](DEMO-SENARYOSU.md) · Yol haritası: [YOL-HARITASI.md](YOL-HARITASI.md)
