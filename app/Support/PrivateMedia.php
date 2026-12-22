<?php

namespace App\Support;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class PrivateMedia
{
    public const SCREENSHOT_MAX_FILES = 3;
    public const SCREENSHOT_MAX_SIDE = 8192;
    public const SCREENSHOT_MAX_PIXELS = 16000000;
    public const PROGRESS_PHOTO_TARGET_BYTES = 100 * 1024;
    private const PROGRESS_PHOTO_ATTEMPTS = [
        [1600, 80], [1600, 65], [1200, 65], [1200, 50], [900, 50], [900, 35], [700, 35],
    ];

    public static function validationRules(string $kind): array
    {
        $policy = config("hai.uploads.{$kind}");
        $maxKb = filter_var($policy['max_kb'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $mimeTypes = $policy['mime_types'] ?? '';
        abort_unless($maxKb && preg_match('#\Aimage/[a-z0-9.+-]+(?:,image/[a-z0-9.+-]+)*\z#i', $mimeTypes),
            503, 'The private upload policy is unavailable.');

        return ['file', "max:{$maxKb}", "mimetypes:{$mimeTypes}", 'image'];
    }

    public static function storeScreenshot(UploadedFile $file, string $field): array
    {
        $info = @getimagesize($file->getPathname());
        if ($file->getSize() > 5 * 1024 * 1024 || ! $info || ! in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)
            || $file->getMimeType() !== $info['mime']) {
            throw ValidationException::withMessages([$field => ['Screenshot harus berupa JPG, JPEG, PNG, atau WebP yang valid, maksimal 5 MB.']]);
        }
        [$width, $height] = $info;
        if ($width < 1 || $height < 1 || max($width, $height) > self::SCREENSHOT_MAX_SIDE
            || $width * $height > self::SCREENSHOT_MAX_PIXELS) {
            throw ValidationException::withMessages([$field => ['Resolusi screenshot maksimal 8192 px per sisi dan 16 megapiksel.']]);
        }
        abort_unless(extension_loaded('gd') && function_exists('imagewebp') && (imagetypes() & IMG_WEBP)
            && function_exists('imagecreatefromjpeg') && function_exists('imagecreatefrompng') && function_exists('imagecreatefromwebp'),
            503, 'Screenshot processing is unavailable.');
        $scale = min(1, 1920 / max($width, $height));
        $targetWidth = max(1, (int) round($width * $scale));
        $targetHeight = max(1, (int) round($height * $scale));
        $memory = ini_parse_quantity((string) ini_get('memory_limit'));
        // Allow decoder overhead and both pixel buffers before allocating either image.
        $required = ($width * $height + $targetWidth * $targetHeight) * 8 + 16 * 1024 * 1024;
        if ($memory > 0 && memory_get_usage(true) + $required > $memory) {
            throw ValidationException::withMessages([$field => ['Resolusi screenshot terlalu besar untuk diproses. Kecilkan resolusi lalu unggah kembali.']]);
        }
        $source = $image = $temporary = null;
        $key = null;
        $disk = Storage::disk('local');
        try {
            $source = match ($info[2]) {
                IMAGETYPE_JPEG => @imagecreatefromjpeg($file->getPathname()),
                IMAGETYPE_PNG => @imagecreatefrompng($file->getPathname()),
                IMAGETYPE_WEBP => @imagecreatefromwebp($file->getPathname()),
            };
            if (! $source) {
                throw ValidationException::withMessages([$field => ['Screenshot rusak atau tidak dapat dibaca. Pilih gambar lain.']]);
            }
            $image = imagecreatetruecolor($targetWidth, $targetHeight);
            abort_unless($image, 503, 'Screenshot processing is unavailable.');
            imagealphablending($image, false);
            imagesavealpha($image, true);
            imagefill($image, 0, 0, imagecolorallocatealpha($image, 0, 0, 0, 127));
            abort_unless(imagecopyresampled($image, $source, 0, 0, 0, 0, $targetWidth, $targetHeight, $width, $height), 503);
            $temporary = tmpfile();
            abort_unless($temporary, 503, 'Screenshot processing is unavailable.');
            if (! @imagewebp($image, $temporary, 85) || ($size = fstat($temporary)['size']) < 1) {
                throw ValidationException::withMessages([$field => ['Konversi screenshot gagal. Pilih gambar lain atau coba kembali.']]);
            }
            rewind($temporary);
            $key = 'mission-evidence/'.Str::uuid().'.webp';
            abort_unless($disk->put($key, $temporary, ['visibility' => 'private']), 503, 'Screenshot storage is unavailable.');

            return ['private_file_key' => $key, 'mime_type' => 'image/webp', 'size_bytes' => $size];
        } catch (Throwable $exception) {
            if ($key !== null) $disk->delete($key);
            throw $exception;
        } finally {
            if (is_resource($temporary)) fclose($temporary);
            unset($source, $image);
        }
    }

    public static function storeProgressPhoto(UploadedFile $file, string $field): array
    {
        $info = @getimagesize($file->getPathname());
        if (! $info || ! in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)
            || $file->getMimeType() !== $info['mime']) {
            throw ValidationException::withMessages([$field => ['Foto harus berupa JPG, JPEG, PNG, atau WebP yang valid.']]);
        }
        [$width, $height] = $info;
        if ($width < 1 || $height < 1 || max($width, $height) > self::SCREENSHOT_MAX_SIDE
            || $width * $height > self::SCREENSHOT_MAX_PIXELS) {
            throw ValidationException::withMessages([$field => ['Resolusi foto maksimal 8192 px per sisi dan 16 megapiksel.']]);
        }
        abort_unless(extension_loaded('gd') && function_exists('imagewebp') && (imagetypes() & IMG_WEBP)
            && function_exists('imagecreatefromjpeg') && function_exists('imagecreatefrompng') && function_exists('imagecreatefromwebp'),
            503, 'Photo processing is unavailable.');
        $memory = ini_parse_quantity((string) ini_get('memory_limit'));
        $required = ($width * $height) * 8 + 16 * 1024 * 1024;
        if ($memory > 0 && memory_get_usage(true) + $required > $memory) {
            throw ValidationException::withMessages([$field => ['Resolusi foto terlalu besar untuk diproses. Kecilkan resolusi lalu unggah kembali.']]);
        }
        $disk = Storage::disk('local');
        $source = null;
        $key = null;
        $best = null;
        try {
            $source = match ($info[2]) {
                IMAGETYPE_JPEG => @imagecreatefromjpeg($file->getPathname()),
                IMAGETYPE_PNG => @imagecreatefrompng($file->getPathname()),
                IMAGETYPE_WEBP => @imagecreatefromwebp($file->getPathname()),
            };
            if (! $source) {
                throw ValidationException::withMessages([$field => ['Foto rusak atau tidak dapat dibaca. Pilih gambar lain.']]);
            }
            foreach (self::PROGRESS_PHOTO_ATTEMPTS as [$maxSide, $quality]) {
                $scale = min(1, $maxSide / max($width, $height));
                $targetWidth = max(1, (int) round($width * $scale));
                $targetHeight = max(1, (int) round($height * $scale));
                $resized = imagecreatetruecolor($targetWidth, $targetHeight);
                abort_unless($resized, 503, 'Photo processing is unavailable.');
                imagealphablending($resized, false);
                imagesavealpha($resized, true);
                imagefill($resized, 0, 0, imagecolorallocatealpha($resized, 0, 0, 0, 127));
                abort_unless(imagecopyresampled($resized, $source, 0, 0, 0, 0, $targetWidth, $targetHeight, $width, $height), 503);
                $temporary = tmpfile();
                abort_unless($temporary, 503, 'Photo processing is unavailable.');
                $ok = @imagewebp($resized, $temporary, $quality);
                $size = $ok ? fstat($temporary)['size'] : 0;
                imagedestroy($resized);
                if (! $ok || $size < 1) {
                    fclose($temporary);

                    continue;
                }
                if ($best === null || $size < $best['size']) {
                    if ($best !== null) fclose($best['handle']);
                    $best = ['handle' => $temporary, 'size' => $size];
                } else {
                    fclose($temporary);
                }
                if ($size <= self::PROGRESS_PHOTO_TARGET_BYTES) {
                    break;
                }
            }
            if ($best === null) {
                throw ValidationException::withMessages([$field => ['Konversi foto gagal. Pilih gambar lain atau coba kembali.']]);
            }
            rewind($best['handle']);
            $key = 'progress-photos/'.Str::uuid().'.webp';
            abort_unless($disk->put($key, $best['handle'], ['visibility' => 'private']), 503, 'Photo storage is unavailable.');

            return ['private_file_key' => $key, 'mime_type' => 'image/webp', 'size_bytes' => $best['size']];
        } catch (Throwable $exception) {
            if ($key !== null) $disk->delete($key);
            throw $exception;
        } finally {
            if (isset($best['handle']) && is_resource($best['handle'])) fclose($best['handle']);
            if (is_resource($source)) imagedestroy($source);
        }
    }

    public static function download(string $key): StreamedResponse
    {
        $disk = Storage::disk('local');
        abort_unless($disk->exists($key), 404);

        return $disk->download($key, null, [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
