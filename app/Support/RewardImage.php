<?php

namespace App\Support;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Catalog images for rewards and vouchers: public (served straight from the public disk,
 * unlike PrivateMedia's signed-download screenshots), converted to WebP, capped at 2 MB.
 */
class RewardImage
{
    public const MAX_SIDE = 2000;
    public const TARGET_BYTES = 2 * 1024 * 1024;

    public static function validationRules(): array
    {
        return ['file', 'max:5120', 'mimes:jpg,jpeg,png', 'image'];
    }

    public static function store(UploadedFile $file, string $field = 'image'): string
    {
        $info = @getimagesize($file->getPathname());
        if (! $info || ! in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG], true) || $file->getMimeType() !== $info['mime']) {
            throw ValidationException::withMessages([$field => ['Gambar harus berupa JPG, JPEG, atau PNG yang valid, maksimal 5 MB.']]);
        }
        [$width, $height] = $info;
        abort_unless(extension_loaded('gd') && function_exists('imagewebp') && (imagetypes() & IMG_WEBP)
            && function_exists('imagecreatefromjpeg') && function_exists('imagecreatefrompng'),
            503, 'Pemrosesan gambar belum tersedia.');
        $scale = min(1, self::MAX_SIDE / max($width, $height));
        $targetWidth = max(1, (int) round($width * $scale));
        $targetHeight = max(1, (int) round($height * $scale));
        $disk = Storage::disk('public');
        $source = $image = null;
        $path = null;
        try {
            $source = match ($info[2]) {
                IMAGETYPE_JPEG => @imagecreatefromjpeg($file->getPathname()),
                IMAGETYPE_PNG => @imagecreatefrompng($file->getPathname()),
            };
            if (! $source) {
                throw ValidationException::withMessages([$field => ['Gambar rusak atau tidak dapat dibaca. Pilih gambar lain.']]);
            }
            $image = imagecreatetruecolor($targetWidth, $targetHeight);
            abort_unless($image, 503, 'Pemrosesan gambar belum tersedia.');
            imagealphablending($image, false);
            imagesavealpha($image, true);
            imagefill($image, 0, 0, imagecolorallocatealpha($image, 0, 0, 0, 127));
            abort_unless(imagecopyresampled($image, $source, 0, 0, 0, 0, $targetWidth, $targetHeight, $width, $height), 503);
            $bytes = null;
            foreach ([85, 70, 55, 40] as $quality) {
                ob_start();
                $ok = imagewebp($image, null, $quality);
                $data = ob_get_clean();
                if ($ok && is_string($data) && $data !== '') {
                    $bytes = $data;
                    if (strlen($data) <= self::TARGET_BYTES) {
                        break;
                    }
                }
            }
            if ($bytes === null) {
                throw ValidationException::withMessages([$field => ['Konversi gambar gagal. Pilih gambar lain atau coba kembali.']]);
            }
            $path = 'rewards/'.Str::uuid().'.webp';
            abort_unless($disk->put($path, $bytes, ['visibility' => 'public']), 503, 'Penyimpanan gambar belum tersedia.');

            return $path;
        } catch (Throwable $exception) {
            if ($path !== null) {
                $disk->delete($path);
            }
            throw $exception;
        } finally {
            if (is_resource($source) || $source instanceof \GdImage) {
                imagedestroy($source);
            }
            if (is_resource($image) || $image instanceof \GdImage) {
                imagedestroy($image);
            }
        }
    }

    public static function delete(?string $path): void
    {
        if ($path) {
            Storage::disk('public')->delete($path);
        }
    }

    public static function url(?string $path): ?string
    {
        return $path ? Storage::disk('public')->url($path) : null;
    }
}
