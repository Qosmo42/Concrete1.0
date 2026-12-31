<?php

declare(strict_types=1);

namespace App\Support;

use Illuminate\Support\Facades\Http;
use League\Flysystem\Config;
use League\Flysystem\FileAttributes;
use League\Flysystem\FilesystemAdapter;
use League\Flysystem\UnableToCopyFile;
use League\Flysystem\UnableToDeleteFile;
use League\Flysystem\UnableToMoveFile;
use League\Flysystem\UnableToReadFile;
use League\Flysystem\UnableToRetrieveMetadata;
use League\Flysystem\UnableToWriteFile;
use League\Flysystem\Visibility;

class CloudinaryFilesystemAdapter implements FilesystemAdapter
{
    public function __construct(
        private readonly string $cloudName,
        private readonly string $apiKey,
        private readonly string $apiSecret,
        private readonly string $folder = 'bee2bix',
    ) {}

    public function getUrl(string $path, ?string $transform = null): string
    {
        $clean = ltrim(str_replace('\\', '/', $path), '/');
        if (str_starts_with($clean, 'http://') || str_starts_with($clean, 'https://')) {
            return $clean;
        }

        $ext = strtolower(pathinfo($clean, PATHINFO_EXTENSION));
        $publicId = $this->toPublicId($clean);

        // Preserve exact SVG format without f_auto rasterization
        if ($transform === null) {
            $transform = $ext === 'svg' ? '' : 'f_auto,q_auto';
        }

        $transformPart = $transform !== '' ? trim($transform, '/') . '/' : '';
        $extPart = $ext === 'svg' ? '.svg' : '';

        return "https://res.cloudinary.com/{$this->cloudName}/image/upload/{$transformPart}{$publicId}{$extPart}";
    }

    public function fileExists(string $path): bool
    {
        $url = $this->getUrl($path, '');

        try {
            $res = Http::timeout(8)->head($url);

            return $res->successful();
        } catch (\Throwable) {
            return false;
        }
    }

    public function directoryExists(string $path): bool
    {
        return true;
    }

    public function write(string $path, string $contents, Config $config): void
    {
        $publicId = $this->toPublicId($path);
        $timestamp = time();
        $signature = $this->sign([
            'invalidate' => 'true',
            'overwrite' => 'true',
            'public_id' => $publicId,
            'timestamp' => (string) $timestamp,
        ]);

        $filename = basename($path) ?: 'upload.png';
        $response = Http::timeout(30)
            ->attach('file', $contents, $filename)
            ->post("https://api.cloudinary.com/v1_1/{$this->cloudName}/image/upload", [
                'api_key' => $this->apiKey,
                'timestamp' => $timestamp,
                'public_id' => $publicId,
                'overwrite' => 'true',
                'invalidate' => 'true',
                'signature' => $signature,
            ]);

        if (! $response->successful()) {
            $err = (string) ($response->json('error.message') ?? $response->body());
            \Illuminate\Support\Facades\Log::error('Cloudinary upload failed', [
                'path' => $path,
                'public_id' => $publicId,
                'status' => $response->status(),
                'error' => $err,
            ]);
            throw UnableToWriteFile::atLocation($path, "Cloudinary upload failed: {$err}");
        }
    }

    public function writeStream(string $path, $contents, Config $config): void
    {
        $data = stream_get_contents($contents);
        if ($data === false) {
            throw UnableToWriteFile::atLocation($path, 'Could not read stream contents.');
        }

        $this->write($path, $data, $config);
    }

    public function read(string $path): string
    {
        $url = $this->getUrl($path, '');
        $response = Http::timeout(20)->get($url);

        if (! $response->successful()) {
            throw UnableToReadFile::fromLocation($path, 'HTTP ' . $response->status());
        }

        return $response->body();
    }

    public function readStream(string $path)
    {
        $data = $this->read($path);
        $stream = fopen('php://temp', 'r+b');
        if ($stream === false) {
            throw UnableToReadFile::fromLocation($path, 'Failed to open temp stream.');
        }
        fwrite($stream, $data);
        rewind($stream);

        return $stream;
    }

    public function delete(string $path): void
    {
        $publicId = $this->toPublicId($path);
        $timestamp = time();
        $signature = $this->sign([
            'invalidate' => 'true',
            'public_id' => $publicId,
            'timestamp' => (string) $timestamp,
        ]);

        $response = Http::timeout(15)
            ->asForm()
            ->post("https://api.cloudinary.com/v1_1/{$this->cloudName}/image/destroy", [
                'api_key' => $this->apiKey,
                'timestamp' => $timestamp,
                'public_id' => $publicId,
                'invalidate' => 'true',
                'signature' => $signature,
            ]);

        if (! $response->successful()) {
            throw UnableToDeleteFile::atLocation($path, $response->body());
        }
    }

    public function deleteDirectory(string $path): void
    {
        // No-op for Cloudinary virtual folders
    }

    public function createDirectory(string $path, Config $config): void
    {
        // Cloudinary creates folders automatically from public_id
    }

    public function setVisibility(string $path, string $visibility): void
    {
        // All uploaded media assets on Cloudinary are public CDN URLs
    }

    public function visibility(string $path): FileAttributes
    {
        return new FileAttributes($path, visibility: Visibility::PUBLIC);
    }

    public function mimeType(string $path): FileAttributes
    {
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $mime = match ($ext) {
            'jpg', 'jpeg' => 'image/jpeg',
            'png' => 'image/png',
            'webp' => 'image/webp',
            'gif' => 'image/gif',
            'svg' => 'image/svg+xml',
            default => 'application/octet-stream',
        };

        return new FileAttributes($path, mimeType: $mime);
    }

    public function lastModified(string $path): FileAttributes
    {
        return new FileAttributes($path, lastModified: time());
    }

    public function fileSize(string $path): FileAttributes
    {
        try {
            $res = Http::timeout(8)->head($this->getUrl($path, ''));
            $len = (int) ($res->header('Content-Length') ?: 0);

            return new FileAttributes($path, fileSize: $len);
        } catch (\Throwable $e) {
            throw UnableToRetrieveMetadata::fileSize($path, $e->getMessage());
        }
    }

    public function listContents(string $path, bool $deep): iterable
    {
        return [];
    }

    public function move(string $source, string $destination, Config $config): void
    {
        try {
            $this->copy($source, $destination, $config);
            $this->delete($source);
        } catch (\Throwable $e) {
            throw UnableToMoveFile::fromLocationTo($source, $destination, $e);
        }
    }

    public function copy(string $source, string $destination, Config $config): void
    {
        try {
            $data = $this->read($source);
            $this->write($destination, $data, $config);
        } catch (\Throwable $e) {
            throw UnableToCopyFile::fromLocationTo($source, $destination, $e);
        }
    }

    private function toPublicId(string $path): string
    {
        $clean = ltrim(str_replace('\\', '/', $path), '/');
        $dir = pathinfo($clean, PATHINFO_DIRNAME);
        $name = pathinfo($clean, PATHINFO_FILENAME);

        $relative = ($dir && $dir !== '.') ? "{$dir}/{$name}" : $name;
        $prefix = trim($this->folder, '/');

        return $prefix !== '' ? "{$prefix}/{$relative}" : $relative;
    }

    /**
     * @param array<string, string> $params
     */
    private function sign(array $params): string
    {
        ksort($params);
        $parts = [];
        foreach ($params as $key => $value) {
            $parts[] = "{$key}={$value}";
        }

        return sha1(implode('&', $parts) . $this->apiSecret);
    }
}
