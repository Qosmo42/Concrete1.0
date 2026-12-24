<?php

namespace App\Enums;

enum AnnouncementCategory: string
{
    case General = 'general';
    case Registration = 'registration';
    case Schedule = 'schedule';
    case Competition = 'competition';
    case Results = 'results';

    /** @return array{label: string, description: string, icon: string} */
    public function definition(): array
    {
        return match ($this) {
            self::General => ['label' => 'Pengumuman Umum', 'description' => 'Informasi dan kabar terbaru COLLECTIVA.', 'icon' => 'megaphone'],
            self::Registration => ['label' => 'Pendaftaran & Seleksi', 'description' => 'Informasi pendaftaran dan hasil seleksi peserta.', 'icon' => 'clipboard-check'],
            self::Schedule => ['label' => 'Technical Meeting & Jadwal', 'description' => 'Jadwal, pengarahan, dan persiapan lomba.', 'icon' => 'calendar-days'],
            self::Competition => ['label' => 'Informasi Perlombaan', 'description' => 'Ketentuan dan informasi setiap arena.', 'icon' => 'trophy'],
            self::Results => ['label' => 'Hasil & Pemenang', 'description' => 'Hasil perlombaan dan pengumuman juara.', 'icon' => 'award'],
        };
    }
}
