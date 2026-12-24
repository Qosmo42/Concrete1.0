# Announcement Center

Pusat pengumuman publik memakai satu route `/announcements` dengan filter
`category`, `competition`, dan `search`. Query diproses server-side, dibatasi
pagination 12 item, dan hanya memakai `Announcement::publiclyVisible()` untuk
mencegah draft atau jadwal masa depan tampil.

Kategori resmi: `general`, `registration`, `schedule`, `competition`, dan
`results`. Definisi label/deskripsi/icon dipusatkan di
`AnnouncementCategory` dan `resources/js/lib/announcementCategories.ts`.

Pengumuman kompetisi tetap terikat ke event melalui foreign key gabungan yang
sudah ada. Pengumuman homepage dan dashboard peserta memakai visibility scope
yang sama.
