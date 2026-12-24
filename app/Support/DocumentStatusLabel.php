<?php

namespace App\Support;

use Illuminate\Support\Str;

class DocumentStatusLabel
{
    public static function security(?string $status): string
    {
        return match ($status) {
            'clean' => 'Pemeriksaan keamanan selesai',
            'pending', 'unavailable' => 'Menunggu pemeriksaan keamanan',
            'failed', 'quarantined' => 'Berkas belum dapat digunakan',
            default => 'Status keamanan belum tersedia',
        };
    }

    public static function securityBadgeColor(?string $status): string
    {
        return match ($status) {
            'clean' => 'success',
            'pending', 'unavailable' => 'warning',
            'failed', 'quarantined' => 'danger',
            default => 'gray',
        };
    }

    public static function review(?string $status): string
    {
        return match ($status) {
            'accepted' => 'Dokumen diterima setelah ditinjau',
            'rejected' => 'Dokumen ditolak',
            'pending' => 'Belum ditinjau panitia',
            default => 'Status peninjauan belum tersedia',
        };
    }

    public static function reviewBadgeColor(?string $status): string
    {
        return match ($status) {
            'accepted' => 'success',
            'rejected' => 'danger',
            'pending' => 'info',
            default => 'gray',
        };
    }

    /** @param list<string>|null $mimeTypes */
    public static function formats(?array $mimeTypes): string
    {
        if (empty($mimeTypes)) {
            return 'Format sesuai ketentuan';
        }

        $labels = collect($mimeTypes)
            ->map(fn (string $mime): string => match (strtolower(trim($mime))) {
                'application/pdf' => 'PDF',
                'image/jpeg', 'image/jpg' => 'JPG',
                'image/png' => 'PNG',
                'image/webp' => 'WEBP',
                'video/mp4' => 'MP4',
                default => strtoupper(Str::after($mime, '/')),
            })
            ->unique()
            ->values();

        return $labels->implode(', ');
    }

    public static function maxSize(?int $kilobytes): ?string
    {
        if ($kilobytes === null || $kilobytes <= 0) {
            return null;
        }

        if ($kilobytes >= 1024) {
            $mib = number_format($kilobytes / 1024, 1, ',', '.');
            $mib = rtrim(rtrim($mib, '0'), ',');

            return "Maks. {$mib} MiB";
        }

        return "Maks. {$kilobytes} KiB";
    }
}
