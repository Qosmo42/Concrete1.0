# Sumber foto produk Rakita

Semua produk di database awalnya memakai `img-default.jpg` (belum ada foto asli dari penjual). Foto di bawah ini adalah **foto representatif** (bukan foto asli produk toko "Singkong Kita"), diambil dari Wikimedia Commons berlisensi terbuka, untuk mengisi katalog agar tidak kosong. Kalau toko sungguhan upload foto asli lewat form produk, foto ini otomatis tergantikan.

| Produk | File | Sumber | Lisensi | Atribusi |
|---|---|---|---|---|
| Dawet Daun Singkong | `20261220142648_rakita_dawet.jpg` | [File:Es Dawet Ayu.jpg](https://commons.wikimedia.org/wiki/File:Es_Dawet_Ayu.jpg) | CC BY-SA 4.0 | Apriani Indarti |
| Comro Frozen isi Oncom | `20261220142649_rakita_combro.jpg` | [File:Combro 2.jpg](https://commons.wikimedia.org/wiki/File:Combro_2.jpg) | CC BY-SA 4.0 | Yuriandrian85 |
| Wingko Singkong Cokelat | `20261220142651_rakita_wingko.jpg` | [File:6. Wingko Babat 2.jpg](https://commons.wikimedia.org/wiki/File:6._Wingko_Babat_2.jpg) | CC BY-SA 4.0 | Danangtrihartanto |
| Mochi Singkong Keju | `20261220142652_rakita_mochi.jpg` | [File:Mochi Cianjur.jpg](https://commons.wikimedia.org/wiki/File:Mochi_Cianjur.jpg) | CC BY-SA 4.0 | Reniniawati |

Catatan kejujuran: foto "Mochi Cianjur" adalah mochi Cianjur generik, bukan varian keju yang disebut di nama produk — representatif terdekat yang tersedia berlisensi terbuka, bukan foto produk sesungguhnya.

Semua file diunduh, diverifikasi sebagai JPEG valid, diresize maks lebar 1200px, disimpan di `storage/app/public/img-produk/` (disk `public` Laravel, diakses via symlink `public/storage`).
