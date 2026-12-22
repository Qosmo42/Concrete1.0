"""Pemetaan 12 kelas dataset -> kategori pemilahan sampah (rekomendasi tempat sampah)."""

SORTING_MAP = {
    "biological":  ("Organik",            "Tempat sampah organik (hijau) / kompos"),
    "battery":     ("B3 (Berbahaya)",     "Drop point limbah B3 - jangan dibuang ke tempat sampah biasa"),
    "paper":       ("Anorganik daur ulang", "Tempat sampah kertas/anorganik (kuning)"),
    "cardboard":   ("Anorganik daur ulang", "Tempat sampah kertas/anorganik (kuning)"),
    "plastic":     ("Anorganik daur ulang", "Tempat sampah plastik/anorganik (kuning)"),
    "metal":       ("Anorganik daur ulang", "Tempat sampah logam/anorganik (kuning)"),
    "brown-glass": ("Anorganik daur ulang", "Tempat sampah kaca (kuning)"),
    "green-glass": ("Anorganik daur ulang", "Tempat sampah kaca (kuning)"),
    "white-glass": ("Anorganik daur ulang", "Tempat sampah kaca (kuning)"),
    "clothes":     ("Tekstil / guna ulang", "Donasi / bank tekstil / daur ulang kain"),
    "shoes":       ("Tekstil / guna ulang", "Donasi / bank tekstil / daur ulang"),
    "trash":       ("Residu",             "Tempat sampah residu (abu-abu) -> TPA"),
}

def kategori(nama_kelas):
    return SORTING_MAP.get(nama_kelas, ("Tidak terpetakan", "-"))
