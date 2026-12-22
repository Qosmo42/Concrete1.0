# Fabwina · Gece çalışması özeti (20.12.2026)

Amaç: Jüri ve kullanıcı testinde çıkan **güven** sorunlarını kapatmak ve ürüne gerçek değer katan 3 eklenti yapmak.
Her değişiklikten sonra 20 veri seti (`node test/calistir.mjs`), performans testi ve tarayıcı testi çalıştırıldı.

**Son durum:**
- 20 veri setinin 20'si de çökmeden açılıyor. Sessiz hata 0: her bozuk veri kullanıcıya bildiriliyor.
- 205 iş emrinde analiz 137 ms sürüyor (önceden 105 iş emri 24 sn sürüyordu).
- Metal ve gıda şablonları 1366 ve 1440 genişlikte açılıyor.
- `dist/` yeniden derlendi.

---

## 1. Güven: "sistem doğru söylüyor mu?" (jüri sorusu 5)

| Önceki sorun | Şimdi |
|---|---|
| "Gecikme önlendi" sayacı butona basınca artıyordu | Önlem önce **"takipte"** olur. Sipariş terminde biterse "önlendi", bitmezse "önlem yetmedi" yazar ve uyarı çıkar. Hat duruşu da öyle: malzeme hat durmadan gelirse "önlendi" sayılır. |
| "Olay çözüldü" yazıyor, sipariş hâlâ gecikiyordu | Artık "Şu anki plana göre zamanında" yazıyor ve takipte olduğu belirtiliyor. |
| Sipariş butonu ana tedarikçiye gidiyordu, önerilen tedarikçiye değil | Butonlar her yerde **önerilen (en hızlı ve güvenilir) tedarikçiyi** kullanıyor ve adını gösteriyor. |
| Tek tık = geri alınamaz sipariş, sevk | **İki adımlı onay** var. İlk tık "Onayla: Yerel Kaynak Market, ~1,7 saat içinde gelir" yazar, ikinci tık siparişi verir. 5 saniye içinde onaylanmazsa geri döner. |
| Yolda sipariş varken yine sipariş öneriyordu (çift sipariş) | Malzeme panelinde "Sipariş zaten yolda: SAS-5101 … aşağıdaki butonlar **ek** sipariş verir" yazıyor. |
| Absürt miktarlar (1.680 motor) ve ekrandan ekrana farklı rakamlar | Miktar hesabı tek yerde: eksik + min. stok, en az "tedarik süresi + 3 gün" kadar, palet katına yuvarlanır. Bütün ekranlar aynı rakamı gösteriyor ve yanında "≈ 8 günlük ihtiyaç" yazıyor. |
| Gıda: "168.000 etiket 30 gün yeter" (gerçekte 14 gün) | **Hata bulundu ve düzeltildi.** Kapsama, önerilen siparişler verilmiş gibi hesaplanıyordu, bu yüzden 13 malzeme yanlış görünüyordu. Artık "yeni sipariş verilmezse ~14 gün" yazıyor; 7 günün altı sarı uyarı. Test: `node test/kapsama.mjs test/veri/N2-normal-gida` → 0 tutarsız. |
| Yatırım geri ödemesi talebi yok sayıyordu | Kazanç yalnızca **satılabilir** ek üretimden hesaplanıyor. "Talep varsayımı" düğmeleri eklendi (aynı kalır / +%10 / +%25 / +%50); "X adet için alıcı yok" satırı da görünüyor. |
| Kök neden yanlış (malzeme yüzünden duran hat "kapasite" görünüyordu) | Kök neden, hattı **şu an** neyin durdurduğuna göre seçiliyor: arıza, malzeme, sıralama ya da kapasite. Kaybedilmiş süre ₺0 görünmüyor. |
| −7 gün geçmiş "ERP verisi" gibi sunuluyordu ama uydurmaydı | "**Örnek geçmiş** · Demo verisi" etiketi var; gerçek kurulumda nereden okunacağı da yazıyor. |
| Sevkiyatlarda uydurma müşteriler, Math.random | Sevkiyatlar gerçek iş emirlerinden türetiliyor; demo tohumlu, her açılışta aynı. |

## 2. Sunum modu (jüri: "adımlar ekranla çelişiyor")
- Her adımın metni **o an gösterilirken** güncel veriden yazılıyor. Şartı kalmayan adım atlanıyor; örneğin duran makine yoksa "Hat durdu" adımı gösterilmiyor.
- Senaryo artık gizli değişiklik yapmıyor: stok sıfırlamıyor, makineleri sessizce başlatmıyor.
- Aksiyondan sonra metin "Yapıldı" olarak güncelleniyor.
- "Ne olursa?" adımı darboğazı değil, **durması en pahalı çalışan makineyi** seçiyor.
- Arıza adımında **operatör tableti** açılıyor; sunucu tabletteki "Arıza" düğmesine basıyor.

## 3. Veri sağlığı (Kişi-4 testlerinden)
- ERP dosyası yüklenince her satır denetleniyor. Örnek: "is_emri.csv:2 IE-24081 atlandı: ürün listesinde olmayan XX-999".
- Sonuç 100 üzerinden bir puan ve indirilebilir bir sorun listesi (CSV) olarak gösteriliyor.
- Uygulama hiçbir veriyle beyaz ekranda kalmıyor; "Veri yüklenemedi · Örnek veriye dön" ekranı çıkıyor. Bu güvenlik ağı bu gece benim kendi kod hatamı da yakaladı.
- Desteklenen formatlar: `;`, `,` ve tab ayraç; tırnaklı alan; Windows-1254 (ANSI Türkçe); `14.500,00`, `₺`, ISO tarih; farklı başlık yazımları.

## 4. Arayüz düzeltmeleri
- **Duraklat** düğmesi eklendi; sunumda anlatırken simülasyon akmıyor.
- 1366 genişlikte sekme adları artık görünüyor (önceden yalnızca ikon vardı).
- Esc sık sorulanları kapatıyor; Enter soruyu gönderiyor.
- "5000 adet 3 günde yetişir mi?" sorusu doğrudan satış kontrolünü açıyor.
- Asistan kutusu açılan panelin üstüne binmiyor.
- Aynı başlıklı bildirimler birleşiyor (×3); ekranda en fazla 3 bildirim kalıyor.
- Zaman çizelgesindeki emoji ikonlar kaldırıldı.

## 5. Yeni fikir eklentileri (yapıldı, çalışıyor)

### a) Vardiya özeti — sol alttaki "Vardiya özeti · paylaş"
Fabrikalarda vardiya sonu raporu bugün elle yazılıp WhatsApp grubuna atılıyor. Bu rapor artık tek tıkla hazırlanıyor:
- üretim ve hattın durumu,
- gecikme riskindeki siparişler,
- duruşlar,
- alınan önlemler (tuttu / yetmedi / takipte),
- yoldaki siparişler,
- sonraki vardiyanın ilk işleri.

"Metni kopyala" ya da ".txt indir" ile paylaşılır. **Jüri sorusu 2'nin cevabı:** kullanıcı yeni bir alışkanlık edinmiyor, bugün elle yaptığı iş otomatikleşiyor.

### b) Operatör tableti — makine paneli → "Operatör tabletini göster"
"Sensör yoksa makine durumunu nereden biliyorsunuz?" sorusunun görsel cevabı.
- Eldivenle basılabilecek büyüklükte 4 düğme: Çalışıyor / Malzeme yok / Arıza / Kalite sorunu.
- Basınca yönetici ekranı, kartlar ve 3D görünüm anında güncelleniyor.

### c) Önlem sonuç takibi — sol üst: "2 önlem takipte · 1 gecikme önlendi · 1 önlem yetmedi"
Ürünün kendi başarısını dürüstçe ölçmesi. **Jüri sorusu 5 ve 6'nın cevabı:** "Sistem kaç gecikmeyi gerçekten önledi?" sorusuna sayıyla yanıt veriyor. Pilot müşteride ROI kanıtı da bu sayaçtan gelir.

---

## 6. Önerilerim (henüz yapılmadı; ekip kararı)

1. **Pilot ölçüm planı (Kişi-3, iş modeli):** İlk ay önlem takip sayaçlarını taban çizgisi olarak kullanın. "Önlenen gecikme × ortalama sözleşme cezası" doğrudan ROI slaytına dönüşür.
2. **Fiyatlandırma tezi:** ERP lisansının üstüne "hat başına aylık" fiyat. Satış konuşması: "ilk ay önlenen tek bir gecikme cezası yıllık ücreti öder." Rakam olarak yalnızca önlem takibinin ölçtüğünü kullanın.
3. **Barkod istasyonu:** Ürün akışı şu an ERP üretim kaydı ve rotadan geliyor. Gerçek kurulumda istasyon başına ₺3–5 bin değerinde bir barkod okuyucu seri no takibini "tahmini"nden "gerçek"e çevirir. Bunu sunumda dürüstçe söyleyin.
4. **Kendi arıza tahmin modeliniz:** Bağlanacak yer hazır: `m.risk`, "arızalanırsa X gün durur" kartı ve "Ne olursa?" paneli. Model olasılık verirse kart "%Y olasılıkla 48 saat içinde" diyebilir. Sensör yoksa ERP'deki arıza geçmişiyle çalışmaya devam eder.
5. **Mobil yönetici özeti:** Vardiya özetinin her sabah 07:30'da otomatik e-posta veya WhatsApp ile gönderilmesi. Bunun için bir sunucu gerekir, hackathon sonrası iş.
6. **Kod bölme:** Paket 500 kB'ı aşıyor (Three.js). Çevrimdışı demoda sorun yok; ileride `import()` ile yüklenebilir.

## 7. Kişi-4 v4 tekrar test listesi
- [ ] `node test/calistir.mjs` → 0 ÇÖKTÜ, 0 SESSİZ HATA
- [ ] `node test/kapsama.mjs test/veri/N2-normal-gida` → tutarsız 0
- [ ] `node test/performans.mjs 200` → analiz < 300 ms
- [ ] Sunum 15 adım: her adımda panel ve metin aynı şeyi söylüyor mu?
- [ ] Sipariş butonu: ilk tık onay soruyor mu, ikinci tık önerilen tedarikçiye mi gidiyor?
- [ ] Sıra değiştir → sol üstte "takipte", sipariş bitince "önlendi" veya "yetmedi"
- [ ] Operatör tableti → Arıza → kart ve 3D anında güncelleniyor mu?
- [ ] Vardiya özeti → kopyala → WhatsApp'a yapıştır, okunuyor mu?
- [ ] İnternet kapalı: `dist/` içinden `python -m http.server` ile açılıyor mu?

---

# Sürüm 2 · Ekip ve sorumluluk (20.12.2026)

| İstek | Ne yapıldı |
|---|---|
| Giriş ekranı, ayrı hesaplar | Açılışta **Giriş yap** ekranı: Patron (Levent Aydın), 6 departman yöneticisi (Satış, Üretim & Planlama, Satınalma, Bakım, Depo, Sevkiyat) ve personel (operatörler, bakım teknisyeni, depo, satış, sevkiyat). Demo'da şifre yok; gerçek kurulumda şirket hesabıyla giriş. Hesap değişince fabrika durumu korunur. |
| Patron / yönetici / personel farkı | Patron her departmanı görür. Yönetici yalnızca kendi departmanının işlerini görür. Personel yalnızca **İşlerim** listesini ve kendi makinesinin tabletini görür. |
| Makineye merkezden emir verilmesin | "Makineyi başlat" yerine **"Operatöre haber ver · Elif"**. İş operatörün listesine düşer; operatör "Çalışıyor"a basınca makine başlar. Arıza → bakım teknisyeni, sevk → sevkiyat personeli, taşıma → depo personeli. |
| 15 dk içinde yapılmazsa hatırlat | Her iletilen iş 15 dk içinde yapılmazsa sorumluya **otomatik hatırlatma** gider ve kartta "Hatırlatıldı" yazar. 30 dk olursa yönetime düşer. Departman uyarıları da 15 dk kuralına bağlandı. Süre `fabrika.json` → `hatirlatma_dk`. |
| Alış/satış emri buradan verilmesin | Malzeme siparişleri **Satınalma'ya talep** olarak gider (Seda Uçar); sipariş ERP'de onun onayıyla açılır. Satış kontrol panelindeki seçenekler **Satış departmanına teklif** olarak gider (Deniz Kaya). Bu kişiler kendi hesaplarıyla girince işi doğrudan yaparlar. |
| Sabah özeti ortada | Giriş yapınca ve her vardiya başında 3D ekranın ortasında **Günaydın** kartı açılır. İçinde dünün özeti, bugünkü teslimler, gecikme riski, çalışmayan makineler, bugün bitecek malzemeler ve önce yapılacak 3 iş var. |
| Fabrika 24 saat çalışmıyor, gün sonu özeti | Vardiya **08:00–18:00** (`fabrika.json` → `vardiya`). Planlama gece üretim yokmuş gibi hesaplıyor. 18:00'de hat durur, **Gün sonu özeti** ortada açılır (kopyala / indir), "Ertesi güne geç" 08:00'e atlar. ERP terminleri vardiya saatlerine taşındı, gecikme senaryosu korundu. |
| Sor kısmına vardiya | Sık sorulanlara "Vardiya durumu" ve "Kim ne yapıyor?" eklendi. "vardiya", "gün sonu", "çalışan", "kim ne yapıyor" soruları ilgili paneli açar. |
| Çalışan paneli + çalışan ekleme | Yeni **Çalışanlar** sekmesi: departman departman herkes, şu an ne iş yaptığı (makine ve durumu, bekleyen iş) ve durum etiketi (Görevde / İş bekliyor / Hatırlatıldı). **+ Çalışan ekle**: ad, departman, rol, unvan, makine. Eklenen kişi giriş ekranına ve görev atamalarına girer. |
| Forklift adları ve verileri | Forkliftler yalnızca görsel; tıklanmaz, adları ve görev verileri kaldırıldı. "Forklift yolu" ifadesi "taşıma yolu" oldu. |
| Yapılacaklar kaydırma | Liste kendi içinde akıcı kayıyor (smooth, ince kaydırma çubuğu, sayfayı sürüklemiyor). |
| Rafa tıklayınca liste | 3D'de rafa tıklayınca **soldan geniş panel** açılır: o raftaki tüm ürünler, her biri "Cam Kavanoz 370cc · Depo · Raf C · Göz 02 · Kat 3" biçiminde; raf 3D'de vurgulanır. |
| Veri kaynağı ve Son olaylar | Sol panelden kaldırıldı. Veri kaynağı (ERP yükleme, veri sağlığı) artık patronun hesap menüsünde. |

**Demo akışı önerisi (2 dk):**
1. Patron olarak gir → Günaydın kartı.
2. "Abkant Pres çalışmıyor" → **Operatöre haber ver**.
3. Hesap menüsü → Çıkış → **Elif K.** olarak gir → İşlerim'de görev → **Çalışıyor**.
4. Patron olarak tekrar gir → kart kalktı.
5. 60× hızla 18:00 → Gün sonu özeti.

## Sürüm 2.1
- **Gelecek 30 gün** sekmesi (sağ panel): tahmini üretim, biten malzeme (ERP ayarıyla karşılaştırma), boş kapasite; gün gün üretim grafiği (geçmiş gri, tahmin mavi, seçili gün koyu; kırmızı nokta = malzeme biter, mavi nokta = bakım); ‹ Oynat/Durdur › Bugün; seçili günün kartı (tahmini üretim, bekleyen iş, olaylar). Seçilen gün 3D'de gösterilir, üstte "Bugüne dön" şeridi çıkar.
- Alttaki zaman çubuğu kaldırıldı.
- Üst çubukta isim kartının yanında görünür **Çıkış** butonu.
