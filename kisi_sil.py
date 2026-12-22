def kisi_sil(rehber):
    silinecek = input("Silinecek isim: ").strip().lower()
    for kisi in rehber:
        if kisi["isim"].lower() == silinecek:
            rehber.remove(kisi)  # Kişiyi listeden çıkar
            print(f" {kisi['isim']} silindi.")
            # Önemli: Döngü sürerken listeden eleman silmek sorun çıkarabilir
            # return ile hemen çıktığımız için döngü devam etmez.
            return
    print(f'"{silinecek}" rehberde bulunamadı.')
