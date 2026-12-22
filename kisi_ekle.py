# İsimde kabul edilen harfler (Türkçe harfler dahil)
HARFLER = "abcçdefgğhıijklmnoöprsştuüvyzwqxABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZWQX "


def kisi_ekle(rehber):
    # İsim doğru girilene kadar sor
    while True:
        isim = input("İsim: ").strip()
        # Kelimeler arasındaki fazla boşlukları teke indir ("Ali   Can" -> "Ali Can")
        isim = " ".join(isim.split())
        hatali = False
        for karakter in isim:
            # Çift isimler için harflerin yanında boşluğa da izin veriyoruz
            if karakter not in HARFLER and karakter != " ":
                hatali = True

        if isim == "":
            print("✘ İsim boş olamaz.")
        elif hatali:
            print("✘ İsimde sadece harf olmalı.")
        else:
            break

    # Aynı isim rehberde varsa tekrar eklemeyelim
    for kisi in rehber:
        if kisi["isim"].lower() == isim.lower():
            print("Uyarı: Bu kişi zaten rehberde kayıtlı!")
            return

    # Numara doğru girilene kadar sor
    while True:
        numara = input("Numara: ").strip()
        if not numara.isdigit():
            print(" Lütfen sadece rakam giriniz.")
        elif len(numara) != 11:
            print(" Numara 11 haneli olmalı.")
        else:
            break

    # Grup doğru girilene kadar sor
    while True:
        grup = input("Grup (aile/okul/iş): ").strip().lower()
        if grup in ("aile", "okul", "iş"):
            break
        print(" Grup aile, okul veya iş olmalı.")

    # Tüm kontroller geçtiyse kişiyi sözlük olarak listeye ekle
    rehber.append({"isim": isim, "numara": numara, "grup": grup})
    print(f"✔️ {isim} rehbere eklendi.")
