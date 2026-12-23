import os

# Ambil path root dari proyek
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, 'data')

# Buat direktori jika belum ada
os.makedirs(DATA_DIR, exist_ok=True)

data_ulasan = [
    {
        "nama": "Kopi Nako Tebet",
        "alamat": "Tebet, Jakarta Selatan",
        "rating": "4.5/5",
        "ulasan": "Tempatnya asik buat nongkrong sore, outdoor vibesnya dapet banget. Kopi susunya enak, tapi kadang terlalu ramai kalau weekend."
    },
    {
        "nama": "Filosofi Kopi Melawai",
        "alamat": "Blok M, Jakarta Selatan",
        "rating": "4.6/5",
        "ulasan": "Klasik, suasananya enak buat ngobrol. Ada wifi lumayan kencang, kopinya juara. Agak pricey tapi worth it."
    },
    {
        "nama": "Workroom Coffee",
        "alamat": "Cikini, Jakarta Pusat",
        "rating": "4.8/5",
        "ulasan": "Tempat wifi kencang di Jakarta Pusat, cocok banget buat nugas atau wfc. Colokan banyak, harganya standar 30-50rb."
    },
    {
        "nama": "Lucky Cat Coffee & Kitchen",
        "alamat": "Kuningan, Jakarta Selatan",
        "rating": "4.7/5",
        "ulasan": "Buka 24 jam! Tempatnya bagus banget, instagramable. Cocok buat nongkrong malam atau nugas lembur. Budget agak lumayan di atas 50rb."
    },
    {
        "nama": "Giyanti Coffee Roastery",
        "alamat": "Menteng, Jakarta Pusat",
        "rating": "4.9/5",
        "ulasan": "Kopinya salah satu yang terbaik di Jakarta. Suasana enak buat santai, tapi kurang cocok buat nugas lama-lama."
    },
    {
        "nama": "Sunyi Coffee",
        "alamat": "Fatmawati, Jakarta Selatan",
        "rating": "4.8/5",
        "ulasan": "Hidden gem yang tenang banget. Pegawainya teman-teman difabel yang ramah. Kopi enak, budget ramah kantong sekitar 30rb."
    },
    {
        "nama": "Peron Skycafe",
        "alamat": "Manggarai, Jakarta Selatan",
        "rating": "4.4/5",
        "ulasan": "Rooftop cafe dengan view kereta. Outdoor vibes mantap apalagi pas sunset. Harga makanan dan minuman terjangkau."
    },
    {
        "nama": "First Crack Coffee",
        "alamat": "Sunter, Jakarta Utara",
        "rating": "4.6/5",
        "ulasan": "Tempat luas, nyaman buat meeting atau nugas. Internet super ngebut dan kopinya bener-bener diracik profesional."
    },
    {
        "nama": "Kopi Lima Detik",
        "alamat": "Panglima Polim, Jakarta Selatan",
        "rating": "4.5/5",
        "ulasan": "Kopi susunya andalan banget. Tempatnya cozy tapi gak terlalu besar. Enak buat nongkrong santai bareng 1-2 temen."
    },
    {
        "nama": "Cecemuwe Cafe & Space",
        "alamat": "Senayan, Jakarta Selatan",
        "rating": "4.7/5",
        "ulasan": "Tempat estetik, ada area rooftop juga. Cocok buat wfc karena tenang dan wifi stabil. Budget sekitar 50rb-100rb."
    },
    {
        "nama": "Halo Niko! Mini",
        "alamat": "Pejaten, Jakarta Selatan",
        "rating": "4.6/5",
        "ulasan": "Vibesnya kayak lagi liburan, perpaduan Yunani dan Jawa. Makanannya unik-unik dan enak buat nongkrong sore."
    },
    {
        "nama": "Kopilot",
        "alamat": "Cipayung, Jakarta Timur",
        "rating": "4.5/5",
        "ulasan": "Hidden gem di Jakarta Timur. Tempat luas, asik buat kumpul keluarga atau nongkrong rame-rame."
    },
    {
        "nama": "Say Something Coffee",
        "alamat": "Meruya, Jakarta Barat",
        "rating": "4.7/5",
        "ulasan": "Suasananya calm banget. Kopi filter mereka enak, pastry juga juara. Colokan lumayan banyak."
    },
    {
        "nama": "Tujuhari Coffee",
        "alamat": "Grand Wijaya, Jakarta Selatan",
        "rating": "4.6/5",
        "ulasan": "Desain minimalis dan enak dipandang. Playlist lagunya enak, nyaman banget buat buka laptop dan kerja berjam-jam."
    },
    {
        "nama": "Sedjuk Bakmi & Kopi",
        "alamat": "SCBD, Jakarta Selatan",
        "rating": "4.8/5",
        "ulasan": "Hidden gem di tengah SCBD. Bakminya juara, kopinya juga enak. Suasananya rimbun kayak di Puncak. Nongkrong asik sambil makan."
    }
]

# Simpan sebagai file .txt per tempat
for item in data_ulasan:
    filename = os.path.join(DATA_DIR, f"{item['nama'].replace(' ', '_').replace('!', '').lower()}.txt")
    content = f"Nama: {item['nama']} | Alamat: {item['alamat']} | Rating: {item['rating']} | Ulasan: {item['ulasan']}"
    with open(filename, 'w', encoding='utf-8') as f:
        f.write(content)

print(f"15 file data ulasan berhasil dibuat di direktori {DATA_DIR}")
