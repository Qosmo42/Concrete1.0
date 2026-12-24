<?php

namespace App\Services\Documents;

use App\Models\CompetitionRequirement;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;

class DocumentFileInspector
{
    public function __construct(private readonly PdfDocumentValidator $pdfValidator) {}

    /** @return array{mime: string, extension: string, size: int, sha256: string} */
    public function inspectPath(string $path, string $clientName, CompetitionRequirement $requirement): array
    {
        if (! is_file($path) || ! is_readable($path)) {
            throw ValidationException::withMessages(['file' => 'Berkas sementara tidak dapat dibaca.']);
        }

        $size = filesize($path);
        if ($size === false || $size < 1) {
            throw ValidationException::withMessages(['file' => 'Berkas kosong atau tidak valid.']);
        }
        $maximumKb = min((int) $requirement->maximum_file_size_kb, (int) config('document_uploads.maximum_file_size_kb', 512000));
        if ($maximumKb < 1 || $size > $maximumKb * 1024) {
            throw ValidationException::withMessages(['file' => 'Ukuran berkas melebihi batas persyaratan.']);
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($path) ?: 'application/octet-stream';
        $safeExtensions = config('document_uploads.mime_extensions', []);
        $normalizedName = str_replace('\\', '/', $clientName);
        $filename = basename($normalizedName);
        if ($filename !== $clientName || preg_match('/[\x00-\x1F\x7F]/', $clientName) || preg_match('/\.(php[0-9]?|phtml|phar|exe|dll|cgi|js|html?|svg|sh|bat|cmd|com|jar|zip)\./i', $filename)) {
            throw ValidationException::withMessages(['file' => 'Nama berkas tidak aman. Ubah nama berkas lalu coba kembali.']);
        }
        $extension = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
        $allowed = array_values(array_intersect($requirement->allowed_mime_types ?? [], array_keys($safeExtensions)));
        if (! in_array($mime, $allowed, true) || ! in_array($extension, $safeExtensions[$mime] ?? [], true) || ! $this->signatureMatches($path, $mime)) {
            throw ValidationException::withMessages(['file' => 'Isi berkas, tipe, dan ekstensi tidak sesuai dengan format yang diizinkan.']);
        }
        if ($mime === 'application/pdf') {
            $this->pdfValidator->validate($path);
        }
        if ($mime === 'video/mp4') {
            $this->validateMp4($path);
        }

        $checksum = hash_file('sha256', $path);
        if (! is_string($checksum)) {
            throw ValidationException::withMessages(['file' => 'Berkas gagal diperiksa. Silakan coba kembali.']);
        }

        return ['mime' => $mime, 'extension' => $extension, 'size' => $size, 'sha256' => $checksum];
    }

    /** @return array{mime: string, extension: string, size: int, sha256: string} */
    public function inspectUpload(UploadedFile $file, CompetitionRequirement $requirement): array
    {
        return $this->inspectPath($file->getRealPath() ?: '', $file->getClientOriginalName(), $requirement);
    }

    private function signatureMatches(string $path, string $mime): bool
    {
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            return false;
        }
        $header = fread($handle, 16);
        fclose($handle);
        if (! is_string($header)) {
            return false;
        }

        return match ($mime) {
            'application/pdf' => str_starts_with($header, '%PDF-'),
            'image/jpeg' => str_starts_with($header, "\xFF\xD8\xFF"),
            'image/png' => str_starts_with($header, "\x89PNG\r\n\x1A\n"),
            'video/mp4', 'video/quicktime' => strlen($header) >= 8 && substr($header, 4, 4) === 'ftyp',
            default => false,
        };
    }

    private function validateMp4(string $path): void
    {
        $binary = config('document_uploads.ffprobe_binary') ?: 'ffprobe';
        if (! is_string($binary)) {
            throw ValidationException::withMessages(['file' => 'Pemeriksaan video belum tersedia.']);
        }
        $process = new Process([$binary, '-v', 'quiet', '-protocol_whitelist', 'file', '-format_whitelist', 'mov',
            '-enable_drefs', '0', '-select_streams', 'v:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', $path]);
        $process->setTimeout((float) config('document_uploads.ffprobe_timeout_seconds', 30));
        try {
            $process->run();
        } catch (ProcessTimedOutException) {
            throw ValidationException::withMessages(['file' => 'Pemeriksaan video melewati batas waktu.']);
        }
        if (! $process->isSuccessful() || trim($process->getOutput()) !== 'video') {
            throw ValidationException::withMessages(['file' => 'Video MP4 rusak atau tidak memiliki aliran video yang dapat diperiksa.']);
        }
    }
}
