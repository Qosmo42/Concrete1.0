<?php

namespace App\Support;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

class MediaStorage
{
    public static function disk(): string
    {
        return (string) config('filesystems.media_disk', 'public');
    }

    public static function isCloudinary(): bool
    {
        return self::disk() === 'cloudinary'
            && filled(config('filesystems.disks.cloudinary.cloud_name'));
    }

    public static function url(?string $path, ?string $transform = null): ?string
    {
        if (blank($path)) {
            return null;
        }

        $clean = trim((string) $path);
        if (str_starts_with($clean, 'http://') || str_starts_with($clean, 'https://')) {
            return $clean;
        }

        if (self::isCloudinary()) {
            $cloudName = (string) config('filesystems.disks.cloudinary.cloud_name');
            $folder = trim((string) config('filesystems.disks.cloudinary.folder', 'bee2bix'), '/');
            $normalized = ltrim(str_replace('\\', '/', $clean), '/');
            $dir = pathinfo($normalized, PATHINFO_DIRNAME);
            $name = pathinfo($normalized, PATHINFO_FILENAME);
            $ext = strtolower(pathinfo($normalized, PATHINFO_EXTENSION));

            $relative = ($dir && $dir !== '.') ? "{$dir}/{$name}" : $name;
            $publicId = $folder !== '' ? "{$folder}/{$relative}" : $relative;

            if ($transform === null) {
                $transform = $ext === 'svg' ? '' : 'f_auto,q_auto';
            }

            $transformPart = $transform !== '' ? trim($transform, '/') . '/' : '';
            $extPart = $ext === 'svg' ? '.svg' : '';

            return "https://res.cloudinary.com/{$cloudName}/image/upload/{$transformPart}{$publicId}{$extPart}";
        }

        $disk = self::disk();

        return Storage::disk($disk)->exists($clean)
            ? Storage::disk($disk)->url($clean)
            : null;
    }

    /**
     * Returns a DomPDF-safe base64 data URI (JPEG/SVG) for either Cloudinary or local media files.
     */
    public static function pdfSafeDataUri(?string $path): ?string
    {
        if (blank($path)) {
            return null;
        }

        if (self::isCloudinary()) {
            // Let Cloudinary transcode PNG/WEBP -> JPEG on the edge so DomPDF embeds it with zero GD dependencies!
            $jpgUrl = self::url($path, 'f_jpg,q_85,w_400,c_limit');
            if (! $jpgUrl) {
                return null;
            }

            try {
                $res = Http::timeout(10)->get($jpgUrl);
                if ($res->successful() && $res->body() !== '') {
                    return 'data:image/jpeg;base64,' . base64_encode($res->body());
                }
            } catch (\Throwable) {
                return null;
            }

            return null;
        }

        $disk = self::disk();
        if (! Storage::disk($disk)->exists($path)) {
            return null;
        }

        return self::localFileToPdfSafeDataUri(Storage::disk($disk)->path($path));
    }

    public static function localFileToPdfSafeDataUri(string $absolutePath): ?string
    {
        if (! is_file($absolutePath) || ! is_readable($absolutePath)) {
            return null;
        }

        $mime = mime_content_type($absolutePath) ?: 'image/png';

        if (in_array($mime, ['image/jpeg', 'image/jpg', 'image/svg+xml'], true) || extension_loaded('gd')) {
            $contents = file_get_contents($absolutePath);

            return $contents !== false ? 'data:' . $mime . ';base64,' . base64_encode($contents) : null;
        }

        if (PHP_OS_FAMILY === 'Windows') {
            $cacheDir = storage_path('app/pdf-logo-cache');
            if (! is_dir($cacheDir)) {
                @mkdir($cacheDir, 0755, true);
            }

            $cachedJpg = $cacheDir . DIRECTORY_SEPARATOR . md5($absolutePath . '|' . filemtime($absolutePath)) . '.jpg';

            if (! is_file($cachedJpg)) {
                $srcEsc = str_replace("'", "''", $absolutePath);
                $dstEsc = str_replace("'", "''", $cachedJpg);
                $ps = "Add-Type -AssemblyName System.Drawing; "
                    . "\$s=[System.Drawing.Image]::FromFile('{$srcEsc}'); "
                    . "\$b=New-Object System.Drawing.Bitmap(\$s.Width,\$s.Height); "
                    . "\$g=[System.Drawing.Graphics]::FromImage(\$b); "
                    . "\$g.Clear([System.Drawing.Color]::White); "
                    . "\$g.DrawImage(\$s,0,0,\$s.Width,\$s.Height); "
                    . "\$b.Save('{$dstEsc}',[System.Drawing.Imaging.ImageFormat]::Jpeg); "
                    . "\$g.Dispose(); \$b.Dispose(); \$s.Dispose();";
                @exec('powershell -NoProfile -NonInteractive -Command ' . escapeshellarg($ps));
            }

            if (is_file($cachedJpg) && is_readable($cachedJpg)) {
                $contents = file_get_contents($cachedJpg);

                return $contents !== false ? 'data:image/jpeg;base64,' . base64_encode($contents) : null;
            }
        }

        return null;
    }
}
