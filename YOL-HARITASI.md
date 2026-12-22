# Fabwina – Potansiyel ve Yol Haritası

## 1. Fikrin özü

Klasik ERP ekranları (Reybex, Logo, Netsis, SAP B1 vb.) veriyi **tablo ve menü** olarak sunar.
Yönetici neyin önemli olduğunu kendisi bulmak zorundadır. Fabwina bunu tersine çevirir:

1. **İstisna yönetimi:** Ekranda yalnızca ilgilenilmesi gereken konular görünür ("Yapılacaklar").
   Her kartın tek bir çözüm butonu vardır: *Sipariş ver*, *Bakım planla*, *Sevk et*.
2. **Mekânsal bağlam:** "Kaynak teli azaldı" yazısı yerine rafın kendisi 3D'de kırmızı yanar.
   Arızalı makine, hattın neresini tıkadığıyla birlikte görünür.
3. **Sor, arama:** Menü ezberlemek yerine "rulman nerede?", "bugün kaç ürün çıktı?" diye sorulur.
4. **Tahmin, tepki değil:** AI sorun olmadan önce haber verir. Arıza olunca değil, olmadan önce.

## 2. Demoda olanlar (ERP verisi; sensör dosyası varsa sapma uyarısı)

- Termin riski + otomatik sıra önerisi (rota süreleri, ayar, stok ve yoldaki siparişlerle)
- Malzeme darboğazı: hangi iş emri, saat kaçta, hangi malzeme; tedarik süresine göre "en geç ne zaman sipariş"
- **Ne olursa:** makine X saat durursa geciken siparişler ve ₺ etkisi
- **Yatırım simülasyonu:** yeni makine 3D'de yerinde; darboğaz kayması, kapasite, enerji, geri ödeme
- **Zaman kaydırıcı:** 7 gün geri, 30 gün ileri; ERP min. stokları vs. önerilen sipariş noktaları
- **Arıza ↔ depo:** bakım planı + yedek parça stoğu + tedarik süresi; bakımı ayar süresine denk getirme
- **Fabrika şablonu:** metal ve gıda; sektör değişince kod değil klasör değişir
- Operatör tableti ile duruş takibi; `sensor.csv` varsa titreşim/sıcaklık/akım sapması ve önleyici bakım
- Arıza sonrası bilgi gecikmesi: departman tepki süresi ve tahmini ₺ maliyet
- Ölü stok, depo yerleşimi, sunum modu

### Departmanlar arası koordinasyon (yeni odak)
- Satış taahhüt kontrolü (kapasite + malzeme tedarik süresi + makine güvenilirliği), kısmi teslim / güvenli tarih / öncelik seçenekleri
- Kök neden analizi ve etki zinciri; her departmana kendi görevi otomatik
- Öngörü: yedek parçasız kritik makineler, tamponu dar siparişler
- Departman görünümleri, mesaj üstlenme ve yönetime eskalasyon

**Sonraki adımlar:** e-posta / Teams / WhatsApp bildirimi, müşteriye otomatik bilgilendirme taslağı,
haftalık satış–üretim (S&OP) toplantı özeti, departman bazında "yanıt süresi" karnesi.

## 3. Sonraki eklemeler (öncelik sırasıyla)

| # | Özellik | Ne kazandırır | Ne gerekir | Zorluk |
|---|---|---|---|---|
| 1 | **Kestirimci bakım (model)**: birkaç aylık sensör + arıza kaydıyla öğrenilmiş tahmin | Eşik + eğilim uyarısının üstüne olasılık ekler ("%Y olasılıkla 48 saat içinde"). | Daha uzun geçmiş veri ve etiketlenmiş arızalar | Orta |
| 2 | **Stok bitiş tahmini + otomatik sipariş önerisi** | Hat "malzeme yok" diye durmaz; fazla stok da bağlanmaz. | ERP stok hareketleri, tedarik süreleri | Düşük |
| 3 | **Doğal dil asistanı (LLM)**: ERP'ye bağlı, araç çağırabilen bir dil modeli (ör. Claude API) | Rapor için birine sormaya veya menüde aramaya gerek kalmaz: "Geçen hafta en çok duran makine hangisi, neden?" | ERP API erişimi, yetkilendirme, sesli komut için mikrofon | Orta |
| 4 | **Darboğaz ve OEE kayıp analizi** | Kapasitenin nerede kaybolduğunu (bekleme, ayar, hız düşüşü) makine bazında gösterir. | Makine durum verisi (çalışıyor/duruyor/arıza) | Düşük-Orta |
| 5 | **Teslim tarihi simülasyonu ("ya şöyle olursa")** | "Bu siparişi alırsam ne zaman teslim ederim?" sorusuna mevcut yük ve arıza riskiyle cevap verir. Dijital ikizin asıl gücü budur. | İş emri rotaları, makine çevrim süreleri | Yüksek |
| 6 | **Görüntü işleme ile kalite kontrol** | Hatalı ürün hattın sonunda değil, oluştuğu makinede yakalanır. | Hatta kamera, etiketli hata görselleri | Yüksek |
| 7 | **Enerji optimizasyonu** | Enerji yoğun işleri ucuz tarife saatlerine kaydırma önerisi | Makine bazında enerji ölçümü (analizör) | Orta |
| 8 | **İş güvenliği** | Kask/yelek yok, forklift yaya alanında gibi durumlarda anında uyarı | Mevcut güvenlik kameraları | Orta-Yüksek |
| 9 | **Mobil + bildirim** | Yönetici fabrikada değilken de kartları telefondan onaylar (WhatsApp/Teams/push). | — | Düşük |

## 4. Demodaki hesaplar ne, gerçek sürümde ne olur?

| Demoda | Gerçek sürümde |
|---|---|
| İş emirleri sabit kapasiteyle ileri sarılıyor, gecikene uygun sıra aranıyor | Gerçek rota/operasyon süreleri, vardiya takvimi, çoklu hat; optimizasyon çözücüsü |
| Reçete × plan ile malzeme ihtiyacı, tedarikçinin ortalama teslim süresi | Geçmiş satınalma siparişlerinden tedarikçi bazında gecikme dağılımı, sipariş defteri + mevsimsellik |
| Anahtar kelimeyle çalışan soru-cevap | ERP'ye araç çağrısıyla bağlı bir dil modeli: serbest soru, çok adımlı analiz, sesli kullanım |
| CSV dışa aktarımı + simüle edilen üretim ilerlemesi | ERP API'den periyodik çekim; üretim kayıtları ve operatör bildirimleri canlı; sensör sonraki aşama |

## 5. Önerilen fazlar

1. **Faz 1 – Canlı izleme (salt okunur):** ERP API'den stok, iş emri, sevkiyat. Fabrika yerleşimi
   kat planından modellenir. Yapılacaklar kartları kurallarla üretilir. *Hızlı değer, düşük risk.*
2. **Faz 2 – Sensör + kestirimci bakım:** Kritik 3-5 makineye sensör. Veri birikirken basit trend
   uyarıları, birkaç ay sonra eğitilmiş model.
3. **Faz 3 – Asistan + tek tık eylemler:** LLM asistanı. Kartlardan ERP'ye yazma (sipariş, iş emri).
   Onay akışı ve yetki rolleri.
4. **Faz 4 – Simülasyon:** Teslim tarihi tahmini, yerleşim değişikliği denemeleri, kapasite planlama.

## 6. Gerçek kuruluma geçmek için gerekenler

- Kullanılan ERP'nin API erişimi (veya veritabanı okuma izni)
- Fabrika kat planı (PDF/DWG yeterli). Makine ve raf konumları buradan modellenir.
- Makine verisi kaynağı: PLC markası/modeli veya takılabilecek sensörler
- Varsa geçmiş arıza/bakım kayıtları (AI'nın eğitimi için en değerli veri)

## 7. Konumlandırma

Bu ürün bir ERP'nin **rakibi değil, üstüne takılan bir katman** olarak konumlanırsa satması
kolaylaşır: Müşteri ERP'sini değiştirmez, mevcut verisine "gözler ve beyin" ekler. Adaptör yapısı
sayesinde aynı ürün farklı ERP'lere bağlanabilir.
