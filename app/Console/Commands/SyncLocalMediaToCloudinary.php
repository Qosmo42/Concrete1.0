<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;

class SyncLocalMediaToCloudinary extends Command
{
    protected $signature = 'bee2bix:sync-media-to-cloudinary';

    protected $description = 'Upload all existing local images in storage/app/public to Cloudinary preserving exact database paths.';

    public function handle(): int
    {
        if (blank(config('filesystems.disks.cloudinary.cloud_name'))
            || blank(config('filesystems.disks.cloudinary.api_key'))
            || blank(config('filesystems.disks.cloudinary.api_secret'))
        ) {
            $this->error('Cloudinary credentials are not configured in .env (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET).');

            return self::FAILURE;
        }

        $localFiles = Storage::disk('public')->allFiles();
        $allowedExt = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'];
        $images = array_values(array_filter($localFiles, function (string $file) use ($allowedExt): bool {
            return in_array(strtolower(pathinfo($file, PATHINFO_EXTENSION)), $allowedExt, true);
        }));

        if (empty($images)) {
            $this->info('No local images found in storage/app/public.');

            return self::SUCCESS;
        }

        $this->info('Uploading ' . count($images) . ' local image(s) to Cloudinary...');
        $uploaded = 0;
        $failed = 0;

        foreach ($images as $relativePath) {
            try {
                $contents = Storage::disk('public')->get($relativePath);
                if ($contents === null) {
                    continue;
                }
                Storage::disk('cloudinary')->put($relativePath, $contents);
                $uploaded++;
                $this->line("  [OK] {$relativePath}");
            } catch (\Throwable $e) {
                $failed++;
                $this->error("  [FAIL] {$relativePath}: {$e->getMessage()}");
            }
        }

        $this->newLine();
        $this->info("Completed: {$uploaded} uploaded, {$failed} failed.");

        return $failed > 0 ? self::FAILURE : self::SUCCESS;
    }
}
