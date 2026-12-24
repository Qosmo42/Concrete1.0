<?php

namespace App\Services\Documents;

use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\ServiceUnavailableHttpException;

class PrivateDocumentStorage
{
    public function name(): string
    {
        return (string) config('document_uploads.disk', 'participant-private');
    }

    public function disk(): FilesystemAdapter
    {
        $name = $this->name();
        $definition = config('filesystems.disks.'.$name);
        $root = is_array($definition) ? (string) ($definition['root'] ?? '') : '';
        $publicRoot = rtrim(str_replace('\\', '/', public_path()), '/');
        $normalizedRoot = rtrim(str_replace('\\', '/', $root), '/');
        $privateBase = rtrim(str_replace('\\', '/', storage_path('app/private')), '/');
        $testBase = rtrim(str_replace('\\', '/', storage_path('framework/testing')), '/');
        $isPublic = $normalizedRoot === $publicRoot || str_starts_with($normalizedRoot.'/', $publicRoot.'/');
        $realRoot = realpath($root);
        $normalizedRealRoot = rtrim(str_replace('\\', '/', $realRoot === false ? $root : $realRoot), '/');
        $resolvedPublic = realpath(public_path());
        $publicEscape = $resolvedPublic !== false && ($normalizedRealRoot === $resolvedPublic || str_starts_with($normalizedRealRoot.'/', rtrim($resolvedPublic, '/').'/'));
        $insidePrivate = $normalizedRoot === $privateBase || str_starts_with($normalizedRoot.'/', $privateBase.'/');
        $insideTest = app()->runningUnitTests() && ($normalizedRoot === $testBase || str_starts_with($normalizedRoot.'/', $testBase.'/'));

        if (! is_array($definition) || ($definition['driver'] ?? null) !== 'local' || ($definition['serve'] ?? false) !== false || $isPublic || $publicEscape || (! $insidePrivate && ! $insideTest) || ($definition['visibility'] ?? null) === 'public') {
            throw new ServiceUnavailableHttpException(null, 'Penyimpanan dokumen belum dikonfigurasi sebagai penyimpanan privat.');
        }

        return Storage::disk($name);
    }
}
