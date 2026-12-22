from pathlib import Path

DOSYA_ADI = "rehber.txt"


def rehberi_yukle():
    # Program açılınca kayıtlı kişileri dosyadan okuyup listeye koyar.
    rehber = []  # Her kişi bir sözlük, hepsi bu listenin içinde duracak
    try:
        with open(DOSYA_ADI, "r", encoding="utf-8") as dosya:
            for satir in dosya:  
                parcalar = satir.strip().split(";")
                if len(parcalar) == 3:  
                    rehber.append({"isim": parcalar[0],
                                   "numara": parcalar[1],
                                   "grup": parcalar[2]})
    except FileNotFoundError:
        # Program ilk kez çalışıyorsa dosya henüz yoktur
        # Hata verip çökmek yerine boş rehberle devam ederiz
        print("Rehber dosyası bulunamadı, yeni oluşturulacak.")
    except PermissionError:
        # Dosyayı okuma izni yoksa program çökmesin
        print(" Hata: rehber.txt okunamadı, dosya izni yok.")
    return rehber  # Doldurulan listeyi çağıran yere ver


def rehberi_kaydet(rehber):
    try:
        # "w" = yazma modu. Dosyayı sıfırlar ve tüm listeyi baştan yazar
        with open(DOSYA_ADI, "w", encoding="utf-8") as dosya:
            for kisi in rehber:
                #kişiyi bir satıra, aralarına ";" koyarak yazarız
                dosya.write(f"{kisi['isim']};{kisi['numara']};{kisi['grup']}\n")  # \n = her kişi yeni satıra
    except PermissionError:
        # Dosya başka programda açıksa ya da izin yoksa buraya düşer
        print(" Hata: rehber.txt'ye yazılamadı. Dosya açıksa kapatın.")
