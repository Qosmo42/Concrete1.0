def kisileri_listele(rehber):
    print(f"--- Rehber ({len(rehber)} kişi) ---")
    sira = 1  # Sayaç 1'den başlar
    for kisi in rehber:
        print(f"{sira}. {kisi['isim']} | {kisi['numara']} | {kisi['grup']}")
        sira = sira + 1  # Her kişiden sonra sayacı bir artır
