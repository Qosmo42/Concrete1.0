<?php

$leaderboardNotice = 'Nama akun, peringkat, dan total poin ranking ditampilkan pada leaderboard selama program kepada Member KOL yang terautentikasi dan Admin Operasional. Nama mengikuti data registrasi atau perubahan melalui Edit Profile. Nomor telepon, data kesehatan, dan foto progres tidak ditampilkan pada leaderboard.';

return [
    'program_terms' => [
        'title' => 'Ketentuan Program',
        'paragraphs' => [
            'Keikutsertaan peserta dalam Haiping 90 Days Slimming Program mengikuti jadwal periode program, check-in harian, serta penugasan misi yang dikelola oleh Start Friday Asia.',
            'Poin diberikan satu kali untuk setiap misi setelah bukti berupa tautan atau screenshot disetujui oleh Admin Operasional. HAI+ berfungsi sebagai platform pencatatan partisipasi program dan tidak digunakan untuk menilai kondisi medis peserta.',
            'Setiap peserta wajib menggunakan informasi akun yang valid dan menjaga kerahasiaan kata sandi masing-masing.',
            $leaderboardNotice,
        ],
    ],
    'progress_data' => [
        'title' => 'Pemrosesan Tracker Pribadi',
        'paragraphs' => [
            'Data berat badan awal, tinggi badan, riwayat berat badan, aktivitas pribadi, serta foto progres hanya dapat diakses oleh pemilik akun. Data tersebut tidak ditampilkan kepada Admin Operasional, peserta lain, maupun leaderboard.',
            'Berat badan dan foto progres tidak memengaruhi perolehan poin maupun peringkat leaderboard.',
        ],
    ],
    'leaderboard' => [
        'title' => 'Ketentuan Leaderboard Program',
        'paragraphs' => [$leaderboardNotice],
    ],
];
