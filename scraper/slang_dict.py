"""
slang_dict.py — Kamus slang & normalisasi query bahasa gaul Indonesia
Dipanggil sebelum query masuk ke RAG chain agar konteks lebih dipahami LLM
"""

# Kamus slang Indonesia → bahasa formal yang lebih mudah diproses LLM
SLANG_DICT: dict[str, str] = {
    # Kualitas & suasana tempat
    "hidden gem": "tempat tidak terkenal tapi bagus",
    "vibesnya dapet": "suasananya nyaman dan enak",
    "vibes": "suasana",
    "cozy": "nyaman",
    "hits": "populer dan ramai",
    "hype": "sedang populer",
    "instagramable": "bagus untuk foto",
    "instagrammable": "bagus untuk foto",
    "aesthetic": "tampilan menarik dan enak dilihat",
    "aesthetic banget": "sangat menarik secara visual",
    "worth it": "sepadan dengan harga",
    "worth": "sepadan",
    "overrated": "terlalu dibesar-besarkan",

    # Aktivitas & kegiatan
    "gaskeun": "ayo segera",
    "nongkrong": "berkumpul santai",
    "ngopi": "minum kopi",
    "nugas": "mengerjakan tugas",
    "wfc": "bekerja dari kafe",
    "wfh": "bekerja dari rumah",
    "meeting": "rapat",
    "chill": "bersantai",

    # Budget & harga
    "budget tipis": "harga murah",
    "budget minim": "harga terjangkau",
    "budget hemat": "harga terjangkau",
    "ramah kantong": "harga murah",
    "mahal dikit": "harga sedikit di atas rata-rata",
    "murah meriah": "harga murah berkualitas baik",

    # Lokasi spesifik Jakarta
    "anak jaksel": "kawasan Jakarta Selatan",
    "jaksel": "Jakarta Selatan",
    "jakpus": "Jakarta Pusat",
    "jakut": "Jakarta Utara",
    "jakbar": "Jakarta Barat",
    "jaktim": "Jakarta Timur",
    "deket mrt": "dekat stasiun MRT",
    "deket lrt": "dekat stasiun LRT",
    "tengah kota": "pusat kota Jakarta",

    # Bahasa gaul umum
    "gue": "saya",
    "lo": "kamu",
    "bgt": "banget",
    "banget": "sangat",
    "sih": "",
    "dong": "",
    "deh": "",
    "nih": "",
    "kak": "",
    "guys": "",
    "bro": "",
}

def normalize_query(query: str) -> str:
    """
    Normalisasi query dengan mengganti istilah slang ke bahasa formal.
    Pencocokan case-insensitive, ganti semua kemunculan.

    Args:
        query: String query asli dari pengguna

    Returns:
        String query yang sudah dinormalisasi
    """
    result = query.lower().strip()

    # Ganti semua slang yang ditemukan (longest match first agar tidak salah ganti)
    sorted_slang = sorted(SLANG_DICT.keys(), key=len, reverse=True)
    for slang in sorted_slang:
        if slang in result:
            result = result.replace(slang, SLANG_DICT[slang])

    # Bersihkan spasi berlebih
    result = ' '.join(result.split())

    return result


if __name__ == "__main__":
    # Contoh penggunaan dan testing
    test_queries = [
        "cari hidden gem cozy buat wfc di jaksel deket MRT",
        "cafe hits instagramable vibesnya dapet budget tipis",
        "nongkrong outdoor worth it anak jaksel",
        "tempat ngopi aesthetic nugas gaskeun",
    ]

    print("=== Slang Normalizer Test ===")
    for q in test_queries:
        normalized = normalize_query(q)
        print(f"Asli   : {q}")
        print(f"Normal : {normalized}")
        print()
