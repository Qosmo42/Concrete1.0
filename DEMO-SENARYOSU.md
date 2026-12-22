# Hackathon Demo Senaryosu (~4 dakika)

Sayfayı yenile ve sağ üstten **▶ Sunum modu**'nu aç. Panel her adımda kamerayı ve paneli kendisi
hazırlar; sen sadece "İleri"ye basıp anlatırsın.

0. **(Ana mesaj) Departmanlar arası kopukluk** — Sunum modunun 2–4. adımları:
   - **Satış söz vermeden önce:** 1.400 adet / 6 gün → "Riskli söz: termine güvenle 1.118 adet; kısmi teslim
     1.118 + 282". Gerekçe departman departman: üretim çalışırlığı, bakımda sık arızalanan makineler, eksik
     malzemeler ve onları zamanında getirecek tedarikçiler. "Kısmi teslimle onayla" → beş departmana görev gider.
   - **Arıza oldu:** darboğaz makinede arıza + yedek parça yok → etki zinciri (60 adet yerine 22 adet, diğer
     müşteriler +3 gün, ₺1,37 milyon) ve "Kim ne yapacak?".
   - **Departmanlar üstleniyor:** görünüm Satış'a geçer, sadece satışın işleri ve mesajları kalır. ⏩ 60× ile
     birkaç saniye beklenirse üstlenilmeyen uyarılar yönetime "İletişim kopukluğu" olarak düşer.
1. **Sabah özeti** — "ERP veriyi tutar, ama yöneticiye *ne yapacağını* söylemez. Burada 4 kutu ve
   sadece aksiyon gerektiren kartlar var. Duruş operatör bildiriminden gelir; sensör dosyası varsa sapma da görünür."
1b. **Sensör uyarısı** — Kaynak Robotu 1 titreşimi yükseliyor. Kart "bakımı en geç …" der; 3D'de makine
   mor işaretlenir. "Bakımı planla" bakım şefine gider. Planlanmazsa alarm eşiğinde makine durur.
2. **Hat durdu** — Panelde **Makineyi başlat**. Konveyör akmaya başlar.
3. **Ne olursa?** — Darboğaz makine 4 saat durursa: hangi siparişler termin kaçırır, toplam ₺ etki
   (duruş maliyeti + sözleşme cezası + telafi edilemeyen kapasite). "Arıza uyarısı paraya çevrildi."
4. **Arıza ↔ depo** — Bakımı yaklaşan makinenin yedek parçası depoda mı, raf gözü nerede; yoksa
   tedarikçi kaç saatte getirir. Bakımı ürün değişim ayarına denk getirince ek duruş sıfır.
5. **Termin riski** — Gantt'ta kırmızı çubuk → **Sırayı değiştir** → hepsi yeşil.
6. **Malzeme darboğazı** — "En geç 11:04'te sipariş verilmeli" → 3D'de raflar işaretli.
6b. **Sipariş zamanı** — Satınalma paneli: "Elektrik motoru 3,3 gün sonra lazım; Anadolu Elektrik
   geçmiş 8 siparişte ortalama 3,1 günde getirdi → şimdi sipariş ver." Tedarikçi karnesinde söz
   verilen ile gerçekleşen süre yan yana. (İstersen ⏩ ile 10× hıza al: hızlı tedarikçiden verilen
   sipariş gelince "ortalama 1,7 → 1,8 saat güncellendi" bildirimi çıkar.)
7. **Zamanda ileri sar** — Kaydırıcı −7 günden +30 güne oynar. "ERP'deki min. stoklarla 30 günde
   8 malzeme biter, ~2.400 adet üretim kaybolur; önerilen sipariş noktalarıyla hiçbiri."
8. **Yatırım** — 3. kaynak robotu mor hayalet olarak hattın yanına konur: darboğaz montaja kayar,
   kapasite +%5, geri ödeme ~4 ay.
9. **Yanlış yatırım** — ₺9,5 milyonluk lazer yenilemesi: darboğaz değil, kapasite artmaz.
10. **Başka sektör** — **Gıda fabrikasını aç**: aynı yazılım, farklı klasör; sunum gıdada baştan başlar.

Yedek: Makine kartında "Demo: operatör bildirimi → Arıza" ile canlı duruş yarat; yedek parça yoksa
kart "Acil parça siparişi" önerir.

**Jüri "gerçekçi mi?" derse:** "Kullandığımız her tablo bugün ERP'lerde var: stok, rota, reçete,
iş emri, tedarikçi, bakım planı. Veri kaynağından kendi CSV'nizi yükleyebilirsiniz. Sensör dosyası
varsa sapma uyarısı açılır; öğrenilmiş tahmin modeli ve dil modeli sonraki aşama."
