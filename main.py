from dosya_islemleri import rehberi_yukle, rehberi_kaydet
from kisi_ekle import kisi_ekle
from kisi_ara import kisi_ara
from kisi_listele import kisileri_listele
from kisi_sil import kisi_sil


def menu():
    rehber = rehberi_yukle()  # Başlarken eski kayıtları getir

    print("=== TELEFON REHBERİ ===")
    print("1 - Kişi ekle")
    print("2 - Kişi ara")
    print("3 - Kişileri listele")
    print("4 - Kişi sil")
    print("0 - Çıkış")

    while True:  # Kullanıcı 0 girene kadar menü tekrar tekrar sorulur
        secim = input("Seçiminiz: ").strip()
        if secim == "1":
            kisi_ekle(rehber)
        elif secim == "2":
            kisi_ara(rehber)
        elif secim == "3":
            kisileri_listele(rehber)
        elif secim == "4":
            kisi_sil(rehber)
        elif secim == "0":
            rehberi_kaydet(rehber)  # Çıkmadan önce değişiklikleri dosyaya yaz
            print("Rehber kaydedildi. Görüşmek üzere!")
            break  # Döngüyü bitirir, program sona erer
        else:
            if secim == "":
                print(" Boş giremezsiniz.")
            elif not secim.isdigit():
                print("Lütfen rakam giriniz.")
            else:
                print("0 ile 4 arasında girin.")


menu()
