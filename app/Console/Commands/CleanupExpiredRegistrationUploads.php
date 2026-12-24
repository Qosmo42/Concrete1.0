<?php

namespace App\Console\Commands;

use App\Enums\UploadSessionStatus;
use App\Models\RegistrationDocument;
use App\Models\RegistrationUploadSession;
use App\Services\Documents\PrivateDocumentStorage;
use Illuminate\Console\Command;

class CleanupExpiredRegistrationUploads extends Command
{
    protected $signature = 'documents:cleanup-expired-uploads {--execute : Remove expired private chunks; default is a dry run}';

    protected $description = 'List or clean expired private registration upload sessions and chunks.';

    public function handle(PrivateDocumentStorage $privateStorage): int
    {
        $disk = $privateStorage->disk();
        $sessions = RegistrationUploadSession::query()->where('expires_at', '<=', now())
            ->whereIn('status', [UploadSessionStatus::Initiated, UploadSessionStatus::Uploading, UploadSessionStatus::Finalizing])
            ->with('chunks')->get();
        $files = $sessions->flatMap(fn ($session) => $session->chunks->pluck('storage_path'))->unique()->values();
        $staleOrphans = collect(array_merge($disk->allFiles('registrations'), $disk->allFiles('.quarantine/registrations')))
            ->filter(function (string $path) use ($disk): bool {
                if (RegistrationDocument::query()->where('disk', config('document_uploads.disk'))->where('file_path', $path)->exists()) {
                    return false;
                }
                try {
                    return $disk->lastModified($path) <= now()->subHours((int) config('document_uploads.session_ttl_hours', 24))->timestamp;
                } catch (\Throwable) {
                    return false;
                }
            })->values();
        $this->components->info(count($sessions).' kedaluwarsa; '.$files->count().' potongan dan '.$staleOrphans->count().' file yatim usang menjadi kandidat.');
        if (! $this->option('execute')) {
            $this->line('Dry-run: tidak ada berkas atau record yang diubah. Gunakan --execute setelah meninjau hasil.');

            return self::SUCCESS;
        }

        foreach ($sessions as $session) {
            if ($disk->delete($session->chunks->pluck('storage_path')->all())) {
                $session->chunks()->delete();
                $session->forceFill(['status' => UploadSessionStatus::Expired])->save();
                $disk->deleteDirectory('.staging/'.$session->id);
            }
        }
        $disk->delete($staleOrphans->all());
        $this->components->info('Cleanup sesi kedaluwarsa selesai. Dokumen pendaftaran tidak disentuh.');

        return self::SUCCESS;
    }
}
