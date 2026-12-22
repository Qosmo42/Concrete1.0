def kisi_ara(rehber):
    # Büyük/küçük harf farkı olmasın diye ikisini de lower() yapıyoruz
    aranan = input("Aranacak isim: ").strip().lower()
    for kisi in rehber:
        if kisi["isim"].lower() == aranan:
            print(f"{kisi['isim']} - {kisi['numara']} ({kisi['grup']})")
            return  # Bulununca aramayı bitir
    # Döngü bitti ve return'e hiç girilmediyse kişi yoktur.
    print(f'"{aranan}" rehberde bulunamadı.')
