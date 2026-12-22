# Kişi-4 test ve jüri raporu: Fabwina v3

**Tarih:** 20.12.2026
**Sürüm:** v3, yeni arayüzün olduğu ve `fabrikatwin-guncel.zip` ile paylaşılan sürüm.
**Kim test etti:** Kişi-4. Rol: test eden, karşı tez kuran ve jüri gibi davranan kişi.

**Nasıl test edildi:**
1. **Otomatik veri testi:** 20 veri seti tarayıcısız yüklendi, analiz edildi ve 10 simülasyon saati çalıştırıldı.
2. **Bağımsız jüri incelemesi:** Benden bağımsız bir değerlendirici uygulamayı jüri gözüyle inceledi.
3. **Bağımsız kullanıcı testi:** Benden bağımsız bir değerlendirici, üretim müdürü rolünde 13 görev denedi.
4. **Tarayıcıdan hatalı dosya yükleme:** Hatalı bir CSV arayüzden yüklendi.
5. **İnternetsiz demo:** Derlenmiş sürüm internet olmadan açıldı.

## Testi yeniden çalıştırmak (her sürümden sonra)

Proje klasöründe sırasıyla:

```
python test/veri-uret.py
node test/calistir.mjs
```

İlki `test/veri/` altına 2 normal ve 18 hatalı veri seti üretir. İkincisi her seti çalıştırır ve sonucu `test/sonuc.json` dosyasına yazar.

Sonuç türleri:
- **TEMİZ:** sorun yok.
- **SESSİZ HATA:** uygulama çalışıyor ama yanlış sonuç gösteriyor.
- **ÇÖKTÜ:** uygulama çöküyor.

---

## 1. Otomatik veri testi sonuçları (v3)

| Set | Ne denendi | Sonuç | Kullanıcının göreceği |
|---|---|---|---|
| N1, N2 | Örnek metal ve gıda verisi | TEMİZ | Normal çalışıyor. |
| H01 | Binlik ayraç: `14.500,00` (Excel TR varsayılanı) | SESSİZ HATA | Satış fiyatı **0** okunuyor. Kâr, yatırım ve ceza hesapları sıfırlanıyor; hiçbir uyarı yok. |
| H02 | ISO tarih: `2026-12-19 18:00` | SESSİZ HATA | Ekranda "tamamı **NaN saat** geç" yazıyor. |
| H03 | Boş rota dosyası | ÇÖKTÜ | Ürün akışı ve yatırım ekranları çöküyor. |
| H04 | Rotada olmayan makine (M99) | SESSİZ HATA | O istasyon yok sayılıyor, hız yanlış hesaplanıyor. |
| H05 | Depoda olmayan raf (E-01-2) | SESSİZ HATA | Stok satırı **sessizce kayboluyor**. |
| H06 | Negatif stok (-5) | SESSİZ HATA | Rafta -5 görünüyor, uyarı yok. |
| H07 | İş emrinde bilinmeyen ürün | **ÇÖKTÜ** | Ekran tamamen boş kalıyor (ayrıntı Bölüm 2'de). |
| H08 | Başlık farklı yazılmış: "Stok Kodu" | ÇÖKTÜ | 75 stok satırının **75'i** düşüyor. Depo boş görünüyor, bazı ekranlar çöküyor. |
| H09 | Virgülle ayrılmış CSV | **ÇÖKTÜ** | Veri yüklenirken çöküyor. |
| H10 | Tamamlanan > sipariş miktarı | SESSİZ HATA | Uyarı yok. |
| H11 | Excel tırnaklı alan: `"Konveyör; Modül"` | SESSİZ HATA | Satır kayıyor ve düşüyor. |
| H12 | Excel'in ANSI (Windows-1254) kaydı | SESSİZ HATA | Türkçe karakterler bozuluyor: "Y�ld�z Otomotiv". |
| H13 | Boş makine listesi | ÇÖKTÜ | Risk ekranı çöküyor. |
| H14 | Operasyon süresi 0 | TEMİZ | (Uyarı verilmesi daha iyi olurdu.) |
| H15 | Aynı iş emri iki kez | SESSİZ HATA | Biri sessizce siliniyor. |
| H16 | Termini geçmiş sipariş | TEMİZ | Sorun yok. |
| H17 | Satınalma geçmişi yok (yeni müşteri) | TEMİZ | Sorun yok. |
| H18 | 45 iş emri | TEMİZ | Çalışıyor ama yavaş. |

**Performans:** Ayrıca ölçüldü; **en kritik bulgu**.

| Açık iş emri | Tek analiz süresi |
|---|---|
| 5 (demo) | 0,003 sn |
| 25 | 0,3 sn |
| 55 | 3,2 sn |
| 105 | **24 sn** |

Gerçek bir fabrikada 50–200 açık iş emri olağan. Analiz her yenilemede çalıştığı için uygulama gerçek veriyle **donar**. Bunun nedeni muhtemelen sıra değişikliği arama algoritması: her olası sırayı tam simülasyonla deniyor. Bu bir tahmin; kodda doğrulanmadı.

## 2. Tarayıcıdan hatalı dosya yükleme

1. "Veri kaynağı → Kendi CSV'lerini yükle" ile H07'deki `is_emri.csv` yüklendi.
2. Sonuç: **ekran tamamen boş** kaldı. Ne bir hata mesajı ne de hangi satırın hatalı olduğu bilgisi çıktı.
3. Sayfa yenilendi: hatalı dosya tarayıcı belleğinde kaldığı için ekran **yine boş** geldi.
4. "Örnek veriye dön" butonu hiç çizilmediği için kullanıcı **kilitleniyor**. Tek çıkış sekmeyi kapatmak.

Jüri önünde kendi verimizi denemek istersek demo burada biter.

## 3. İnternetsiz demo testi

- Uygulama hiçbir dış adrese istek atmıyor. Font, 3D kütüphanesi ve veriler paketin içinde. Bu, ağ isteklerinden ve derlenmiş dosyalardan doğrulandı.
- `dist/index.html` dosyasına **çift tıklanarak açılamaz**, çünkü tarayıcı file:// üzerinden modül ve CSV yüklemeyi engelliyor. Yerel bir sunucu şart.
- Daha önce önerilen `npx serve` komutu paketi ilk seferde **internetten indirir**; demo günü kullanılmamalı.
- **Doğrulanan internetsiz yöntem:** `dist` klasöründe `python -m http.server 5180` çalıştırıp tarayıcıda `http://localhost:5180` açmak. Bu yolla 3D sahne, kartlar ve veriler sorunsuz yüklendi; konsolda hata yok.
- Ayrıca uygulamanın her açılışta farklı başlaması (rastgele sevkiyat ve sayaçlar) prova ile canlı sunumu farklılaştırıyor.

**Demo günü kontrol listesi:**
- Laptopta Python kurulu olsun.
- `dist` klasörü masaüstünde olsun.
- Wi-Fi kapalıyken bir kez prova edilsin.
- Yedek olarak 3 dakikalık ekran kaydı videosu hazır olsun.

## 4. Jüri soruları: bu sürümün cevapları

| Soru | v3 cevabı | Durum |
|---|---|---|
| **Bu problemi gerçekten yaşayan biri var mı?** | Kullanıcı testinde üretim müdürü "seri no izlenebilirliği ve neden açıklaması benim ERP'imde yok" dedi (ERP'ye göre fark: 8/10). Ama **gerçek bir fabrikadan görüşme ya da alıntı yok**. | Eksik: en az 2 fabrika görüşmesi gerekli. |
| **Kullanıcı neden mevcut yöntemini bıraksın?** | Ürünü bırakması gerekmiyor; ERP'nin üstüne oturuyor. Değer: "ne yapmalıyım" kartları, satışın söz vermeden kapasite kontrolü, tedarikçi karnesi. Kullanıcının güven puanı ise **3/10**, ekibine henüz önermiyor. | Güven düzeltilmeden ikna etmez. |
| **Excel ile aynı işlem yapılabiliyor mu?** | Stok listesi, eksik malzeme ve sipariş takvimi Excel'de yapılabilir. Yapılamayanlar: kök neden (arıza mı, malzeme mi, sıra mı), sıra değişikliğinin etkisini anında hesaplama, "bu siparişi alabilir miyiz?" simülasyonu, departmanlara otomatik görev ve eskalasyon. | Sunumda bu ayrım net söylenmeli. |
| **Yapay zekâ hangi somut avantajı sağlıyor?** | Dürüst cevap: çekirdekte **büyük dil modeli yok**. Kural ve simülasyon tabanlı bir planlama motoru var. "Asistan" anahtar kelimeyle eşleşiyor ve anlamadığı soruya alakasız cevap veriyor. Ekibin sensörlü arıza tahmin modeli bu sürümde yok. | **Risk:** jüri "YZ nerede?" diye sorar. Ya asistan gerçek bir dil modeline bağlanmalı ya da sunumda "açıklanabilir planlama motoru" denmeli. |
| **Sistem yanlış sonuç verirse ne oluyor?** | Bu sürümün **en zayıf noktası**: <ul><li>Sistem "Olay çözüldü" ve "hat duruşu önlendi" diyor ama sorun sürüyor.</li><li>Sipariş butonu önerilen değil yavaş tedarikçiye gidiyor ve onay sormuyor.</li><li>Hatalı veride sessizce 0 ya da NaN gösteriyor; tek bir kötü satır ekranı boşaltıyor.</li></ul> | Onay adımı, "tahmin" etiketi, veri doğrulama ekranı ve sonuç takibi şart. |
| **Firma neden bu ürüne para ödesin?** | Ölçülebilir faydalar: önlenen gecikme cezası, önlenen hat duruşu (saati ₺18.000 varsayımı), doğru zamanda verilen sipariş, ölü stok (₺347 bin göründü). Ancak bu sayılar **demo verisinden**; "önlendi" sayaçları da şu an yanlış artıyor. | Kişi-3 iş modeline doğrulanmış sayılar koymalı (Bölüm 6). |
| **Kullanıcı ekrana bakınca ne yapacağını anlıyor mu?** | Evet; en güçlü yön. Kullanıcı ilk 10 saniyede sorunu ve ilk tıklayacağı butonu buldu (kolaylık: 7/10). Zayıf yanlar: laptopta sekmeler sadece ikon, jargon ("darboğaz", "katkı payı", "iyimser bitiş"), kontrolsüz hız butonu. | İyi, küçük düzeltmeler yeter. |
| **Bu özelliği çıkarırsak ürün değer kaybeder mi?** | Aşağıdaki tablo. | |
| **İnternet kesilirse demoyu nasıl göstereceğiz?** | Uygulama tamamen yerel çalışıyor ve Python sunucusuyla internetsiz doğrulandı (Bölüm 3). | Hazır. Prova ve yedek video kaldı. |

**Özellikleri tek tek çıkarsak ne olur?**

| Özellik | Çıkarılırsa |
|---|---|
| Yapılacaklar kartları ve kök neden | Ürün değerinin çoğu gider. **Çekirdek.** |
| "Bu siparişi alabilir miyiz?" (satış kontrolü) | Büyük kayıp. Jüri ve kullanıcının ikisi de en iyi özellik dedi. **Çekirdek.** |
| Ürün pasaportu ve seri no | Kullanıcının favorisi, ama veri kaynağı (istasyon okutması) gerçekte yok. **Dürüst anlatılırsa güçlü.** |
| Tedarikçi karnesi ve sipariş zamanı | Gerçekten ERP'den türetiliyor. **Tut.** |
| 3D sahne | Sunum etkisi yüksek, karar değeri düşük. **Tut ama ana mesaj olmasın.** |
| Yatırım simülasyonu | Hesap şu an yanıltıcı (talep yok sayılıyor). **Düzeltilmezse çıkar.** |
| Zaman çubuğu (−7 / +30 gün) | Geçmiş rastgele üretiliyor. **Geçmişi kaldır, geleceği tut.** |
| Rastgele sevkiyatlar | Değer katmıyor, güven düşürüyor. **İş emirlerinden türet ya da çıkar.** |
| Departman mesajları ve eskalasyon | Fikir güçlü, metinler uzun ve bayatlıyor. **Sadeleştir.** |

## 5. Geliştiricilere: düzeltme listesi

Öncelik sırasıyla.

**P0: demo ve güven**
1. **Hatalı dosya ekranı boşaltıyor.**
   - Yükleme sırasında doğrulama yap; hatalı satırları "satır 3: ürün XX-999 bulunamadı" gibi listele.
   - Sorunlu satırı atlayıp devam et.
   - Hata olsa bile "Örnek veriye dön" butonu her zaman görünsün.
   - İlgili kod: `erp.js` `init()`, `main.js` dosya yükleme bölümü.
2. **Performans.**
   - Sıra değişikliği aramasını sınırla: yalnızca geciken siparişi birkaç pozisyon öne almayı dene.
   - Analizi dakikada bir ve önbellekli çalıştır.
   - Hedef: 200 iş emrinde 0,5 sn altı. Bunu H18'i 200'e çıkararak test et.
3. **"Çözüldü" ve "önlendi" yalnızca gerçek sonuçtan sonra yazılsın.**
   - Sayaç işlem yapıldığı anda değil, sipariş gerçekten termininde bittiğinde ya da hat durmadığında artsın.
   - İlgili kod: `db.stats` ve `main.js` yaklaşık 477. satır.
4. **Sipariş butonu ekranda "önerilen" diye gösterilen tedarikçiye gitsin.**
   - Onay sorsun (miktar, tedarikçi, geliş saati).
   - Yolda sipariş varken yeni sipariş önermesin.
5. **Sunum adım metinleri her adımda yeniden hesaplansın.** Senaryo makineleri gizlice başlatmasın, stoğu gizlice sıfırlamasın; 6, 7 ve 8. adımlar şu an kendini yalanlıyor.
6. **Demo her açılışta aynı başlasın.** `Math.random` yerine sabit tohum kullan.

**P1: veri okuma**

7. Sayı okuma binlik ayracı tanısın: `14.500,00` → 14500. İlgili kod: `erp.js` `num()`.
8. Tarih okuma ISO biçimini de tanısın, okunamayanı uyarsın. İlgili kod: `parseDate()`.
9. CSV okuyucu:
   - ayracı kendisi algılasın (`;`, `,` ya da tab);
   - tırnaklı alanları doğru bölsün;
   - Windows-1254 kodlamasını tanısın (UTF-8 çözümünde "�" çıkarsa 1254 ile yeniden oku).
10. Başlık eşleştirme esnek olsun: "Stok Kodu", "stok kodu" ve "stok_kodu" aynı sütun sayılsın.
11. Bilinmeyen ürün, makine ya da raf, negatif stok, yinelenen kayıt ve tamamlanan > miktar durumlarında **veri kalite paneli** uyarı göstersin.
12. Tüm ekranlarda tek bir eksik malzeme ve bitiş saati hesabı kullanılsın. Şu an aynı malzeme için 48, 168 ve 216 makara gibi farklı sayılar çıkıyor.
13. Kök neden malzeme duruşunu da tanısın; şu an "kapasite yetmiyor" deyip suçu Satış'a yazıyor.
14. Yatırım getirisi satılabilir taleple sınırlansın.
15. Sipariş miktarı önerileri gerçek ihtiyaca göre olsun; şu an 1.680 motor öneriyor.

**P2: arayüz**

16. Hız butonuna durdur seçeneği eklensin.
17. Laptop genişliğinde (1366) sekme adları görünsün.
18. Satış formu taşmasın; "Saat" alanı şu an görünmüyor.
19. "Sık sorulanlar" listesi Esc ile kapansın.
20. Asistan anlamadığı soruda bunu söylesin. "2 günde 500 adet" gibi soruları satış kontrolüne yönlendirsin.

## 6. Kişi-3'e: sunum ve iş modeli için notlar

- **"Yalnızca ERP verisi, sensörsüz" iddiası tam doğru değil.** Makine durumu ve istasyon geçişleri operatör tabletinden gelmeli. Önerilen dürüst cümle: "ERP verisi + operatörün tek dokunuşla girdiği duruş bildirimi; sensör yatırımı gerekmez."
- **YZ iddiası.** Ya asistan gerçek bir dil modeline bağlanmalı ya da sunumda "açıklanabilir planlama motoru" denmeli. Ekibin sensörlü arıza tahmin modeli "ikinci faz / premium modül" olarak konumlanabilir.
- **Gösterilecek en güçlü an:** "Bu siparişi alabilir miyiz?" (net hüküm, gerekçe, kısmi teslim). İkinci olarak ürün pasaportu.
- **Gösterilmemesi gerekenler** (düzelene kadar):
  - yatırım geri ödemesi;
  - "önlendi" sayaçları;
  - sunum modunun 6, 7 ve 8. adımları;
  - kendi CSV'mizi canlı yükleme.
- **İş modeli için doğrulanmış sayı yok.** "Saatlik hat maliyeti ₺18.000" ve "₺347 bin ölü stok" demo varsayımı. Bunları "örnek fabrika verisiyle" diye etiketle ya da bir fabrikadan gerçek sayı al.
- **Jürinin soracağı en zor 3 soru:**
  1. "Ekranda 'ERP kayıtlarından' yazıyor ama sevkiyatlar rastgele. Hangi ekran gerçek veri?"
  2. "Sistem yanlış departmanı suçlarsa ne olur?"
  3. "200 iş emrili gerçek bir fabrikada çalışıyor mu?" (Şu an hayır.)
- **Kurulum argümanı:** Uygulama internetsiz ve sunucusuz çalışabiliyor; tek bir laptopta yerel sunucuyla açılıyor. KOBİ için "bulut zorunlu değil, veri fabrikadan çıkmaz" iyi bir satış cümlesi.

## 7. Bir sonraki sürümde (v4) yeniden test edilecekler

- `node test/calistir.mjs`: P0 ve P1 maddeleri düzeldiyse H01–H15 setleri TEMİZ ya da "uyarı gösterildi" olmalı.
- H18'i 200 iş emrine çıkar; analiz süresi 0,5 sn altında mı?
- Kullanıcı testinin 13 görevi tekrar denensin; güven puanı 3/10'dan yukarı çıkmalı.
- Sunum modu baştan sona izlensin: metin ile panel çelişiyor mu?
- Wi-Fi kapalıyken demo provası yapılsın.
