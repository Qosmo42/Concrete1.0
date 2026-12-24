<?php

namespace App\Http\Controllers\Participant;

use App\Enums\MemberRole;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Enums\UploadSessionStatus;
use App\Http\Controllers\Controller;
use App\Models\CompetitionRequirement;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\RegistrationMember;
use App\Models\RegistrationUploadSession;
use App\Models\User;
use App\Services\Documents\PrivateDocumentStorage;
use App\Services\Documents\RegistrationDocumentManager;
use App\Services\RegistrationAvailability;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class RegistrationUploadSessionController extends Controller
{
    public function index(Request $request, Registration $registration): JsonResponse
    {
        $this->authorize('update', $registration);
        $sessions = $registration->uploadSessions()->where('user_id', $request->user()->id)
            ->whereIn('status', ['initiated', 'uploading'])->where('expires_at', '>', now())
            ->latest()->limit(10)->get(['id', 'competition_requirement_id', 'registration_member_id', 'original_filename', 'expected_size', 'chunk_size', 'expected_chunks', 'expires_at']);

        return response()->json(['sessions' => $sessions->map(fn (RegistrationUploadSession $session): array => [
            'id' => $session->id, 'requirementId' => $session->competition_requirement_id,
            'memberId' => $session->registration_member_id, 'fileName' => $session->original_filename,
            'fileSize' => $session->expected_size, 'chunkSize' => $session->chunk_size,
            'expectedChunks' => $session->expected_chunks, 'expiresAt' => $session->expires_at->toISOString(),
        ])]);
    }

    public function store(Request $request, Registration $registration, RegistrationAvailability $availability): JsonResponse
    {
        $this->authorize('update', $registration);
        $data = $request->validate([
            'requirementId' => ['required', 'integer', 'min:1'],
            'memberId' => ['nullable', 'integer', 'min:1'],
            'fileName' => ['required', 'string', 'max:255'],
            'fileSize' => ['required', 'integer', 'min:1', 'max:524288000'],
            'sha256' => ['nullable', 'regex:/^[a-f0-9]{64}$/i'],
        ]);
        $fileName = $data['fileName'];
        if (! is_string($fileName)) {
            throw ValidationException::withMessages(['fileName' => 'Nama berkas tidak valid.']);
        }
        $normalizedName = str_replace('\\', '/', $fileName);
        if ($normalizedName !== $fileName || preg_match('/[\x00-\x1F\x7F]/', $fileName)) {
            throw ValidationException::withMessages(['fileName' => 'Nama berkas tidak valid.']);
        }
        $competition = $registration->competition;
        $ready = $availability->forCompetition($competition);
        if (! $ready['available']) {
            throw ValidationException::withMessages(['registration' => $ready['reason']]);
        }
        $requirement = CompetitionRequirement::query()->where('competition_id', $registration->competition_id)
            ->whereKey($data['requirementId'])->where('type', RequirementType::Document->value)->firstOrFail();
        $member = $this->scopedMember($registration, $requirement, $data['memberId'] ?? null);
        $limit = min((int) $requirement->maximum_file_size_kb, (int) config('document_uploads.maximum_file_size_kb', 512000)) * 1024;
        if ($limit < 1 || $data['fileSize'] > $limit) {
            throw ValidationException::withMessages(['fileSize' => 'Ukuran berkas melebihi batas persyaratan.']);
        }
        $chunkSize = $this->effectiveChunkSize();
        $chunks = (int) ceil($data['fileSize'] / $chunkSize);
        if ($chunks > 400) {
            throw ValidationException::withMessages(['fileSize' => 'Jumlah potongan melebihi batas upload.']);
        }
        $session = DB::transaction(function () use ($request, $registration, $requirement, $member, $data, $normalizedName, $chunkSize, $chunks): RegistrationUploadSession {
            User::query()->lockForUpdate()->findOrFail($request->user()->id);
            abort_if($request->user()->registrationUploadSessions()->whereIn('status', ['initiated', 'uploading', 'finalizing'])->where('expires_at', '>', now())->count() >= 3, 429, 'Terlalu banyak sesi upload yang aktif.');
            $reservedBytes = (int) $request->user()->registrationUploadSessions()
                ->whereIn('status', ['initiated', 'uploading', 'finalizing'])->where('expires_at', '>', now())->sum('expected_size');
            abort_if($reservedBytes + $data['fileSize'] > 524288000, 429, 'Batas total unggahan aktif per akun adalah 500 MiB. Selesaikan atau batalkan sesi lain terlebih dahulu.');

            return RegistrationUploadSession::query()->create([
                'id' => (string) Str::uuid(), 'registration_id' => $registration->id,
                'competition_id' => $registration->competition_id, 'competition_requirement_id' => $requirement->id,
                'registration_member_id' => $member?->id, 'user_id' => $request->user()->id,
                'original_filename' => basename($normalizedName),
                'expected_size' => $data['fileSize'], 'expected_sha256' => isset($data['sha256']) ? strtolower($data['sha256']) : null,
                'chunk_size' => $chunkSize, 'expected_chunks' => $chunks, 'status' => UploadSessionStatus::Initiated,
                'expires_at' => now()->addHours((int) config('document_uploads.session_ttl_hours', 24)),
            ]);
        }, attempts: 3);

        return response()->json(['id' => $session->id, 'chunkSize' => $session->chunk_size, 'expectedChunks' => $chunks, 'expiresAt' => $session->expires_at->toISOString(), 'receivedChunks' => []], 201);
    }

    public function resume(Request $request, Registration $registration, RegistrationUploadSession $uploadSession): JsonResponse
    {
        $this->authorizeSession($request, $registration, $uploadSession);
        abort_if($uploadSession->expires_at->isPast() || in_array($uploadSession->status, [UploadSessionStatus::Cancelled, UploadSessionStatus::Expired, UploadSessionStatus::Failed], true), 410);

        return response()->json([
            'id' => $uploadSession->id,
            'chunkSize' => $uploadSession->chunk_size,
            'expectedChunks' => $uploadSession->expected_chunks,
            'receivedChunks' => $uploadSession->chunks()->orderBy('chunk_index')->get(['chunk_index', 'byte_size'])->map(fn ($chunk): array => ['index' => $chunk->chunk_index, 'size' => $chunk->byte_size]),
            'status' => $uploadSession->status->value,
            'expiresAt' => $uploadSession->expires_at->toISOString(),
        ]);
    }

    public function chunk(Request $request, Registration $registration, RegistrationUploadSession $uploadSession, int|string $index, PrivateDocumentStorage $privateStorage, RegistrationAvailability $availability): JsonResponse
    {
        $this->authorizeSession($request, $registration, $uploadSession);
        $this->assertRegistrationAvailable($registration, $availability);
        $index = (int) $index;
        $file = $request->file('file');
        if (! $file instanceof UploadedFile || ! $file->isValid()) {
            throw ValidationException::withMessages(['file' => 'Potongan berkas tidak valid.']);
        }

        $result = DB::transaction(function () use ($registration, $uploadSession, $index, $file, $privateStorage, $availability): array {
            $this->assertRegistrationAvailable($registration, $availability);
            $locked = RegistrationUploadSession::query()->where('registration_id', $registration->id)->lockForUpdate()->findOrFail($uploadSession->id);
            $this->assertActive($locked);
            abort_if($index < 0 || $index >= $locked->expected_chunks, 422, 'Indeks potongan tidak valid.');
            $expectedSize = min($locked->chunk_size, $locked->expected_size - ($index * $locked->chunk_size));
            if ($file->getSize() !== $expectedSize) {
                throw ValidationException::withMessages(['file' => 'Ukuran potongan tidak sesuai.']);
            }
            $hash = hash_file('sha256', $file->getRealPath() ?: '');
            if (! is_string($hash)) {
                throw ValidationException::withMessages(['file' => 'Potongan berkas tidak dapat diperiksa.']);
            }
            $existing = $locked->chunks()->where('chunk_index', $index)->first();
            if ($existing !== null) {
                if ($existing->sha256 !== $hash || $existing->byte_size !== $file->getSize()) {
                    throw ValidationException::withMessages(['file' => 'Indeks potongan ini telah digunakan oleh isi yang berbeda.']);
                }

                return ['index' => $index, 'received' => true, 'duplicate' => true];
            }

            $disk = $privateStorage->disk();
            $path = '.staging/'.$locked->id.'/chunks/'.$index.'.part';
            $stream = fopen($file->getRealPath() ?: $file->getPathname(), 'rb');
            if ($stream === false || ! $disk->put($path, $stream)) {
                if (is_resource($stream)) {
                    fclose($stream);
                }
                throw ValidationException::withMessages(['file' => 'Potongan tidak dapat disimpan.']);
            }
            fclose($stream);
            $locked->chunks()->create(['chunk_index' => $index, 'sha256' => $hash, 'byte_size' => $file->getSize(), 'storage_path' => $path]);
            if ($locked->status === UploadSessionStatus::Initiated) {
                $locked->forceFill(['status' => UploadSessionStatus::Uploading])->save();
            }

            return ['index' => $index, 'received' => true, 'duplicate' => false];
        }, attempts: 3);

        return response()->json($result);
    }

    public function finalize(Request $request, Registration $registration, RegistrationUploadSession $uploadSession, RegistrationDocumentManager $documents, PrivateDocumentStorage $privateStorage, RegistrationAvailability $availability): JsonResponse
    {
        $this->authorizeSession($request, $registration, $uploadSession);
        $this->assertRegistrationAvailable($registration, $availability);
        $document = DB::transaction(function () use ($request, $registration, $uploadSession, $documents, $privateStorage, $availability): RegistrationDocument {
            $this->assertRegistrationAvailable($registration, $availability);
            $locked = RegistrationUploadSession::query()->where('registration_id', $registration->id)->lockForUpdate()->findOrFail($uploadSession->id);
            if ($locked->status === UploadSessionStatus::Completed) {
                $completedQuery = $registration->documents()->where('competition_requirement_id', $locked->competition_requirement_id);
                $locked->registration_member_id === null
                    ? $completedQuery->whereNull('registration_member_id')
                    : $completedQuery->where('registration_member_id', $locked->registration_member_id);

                return $completedQuery->firstOrFail();
            }
            $this->assertActive($locked);
            if ($locked->chunks()->count() !== $locked->expected_chunks) {
                throw ValidationException::withMessages(['upload' => 'Masih ada potongan yang belum diterima.']);
            }
            $chunks = $locked->chunks()->orderBy('chunk_index')->get();
            foreach ($chunks as $expectedIndex => $chunk) {
                if ($chunk->chunk_index !== $expectedIndex) {
                    throw ValidationException::withMessages(['upload' => 'Urutan potongan belum lengkap.']);
                }
            }
            $locked->forceFill(['status' => UploadSessionStatus::Finalizing])->save();
            $disk = $privateStorage->disk();
            $assemblyPath = $disk->path('.staging/'.$locked->id.'/assembled.tmp');
            if (! is_dir(dirname($assemblyPath)) && ! mkdir(dirname($assemblyPath), 0700, true) && ! is_dir(dirname($assemblyPath))) {
                throw ValidationException::withMessages(['upload' => 'Penyimpanan sementara tidak tersedia.']);
            }
            $output = fopen($assemblyPath, 'wb');
            if ($output === false) {
                throw ValidationException::withMessages(['upload' => 'Berkas tidak dapat dirakit.']);
            }
            try {
                foreach ($chunks as $chunk) {
                    $input = $disk->readStream($chunk->storage_path);
                    if (! is_resource($input)) {
                        throw ValidationException::withMessages(['upload' => 'Potongan berkas sementara tidak ditemukan.']);
                    }
                    stream_copy_to_stream($input, $output);
                    fclose($input);
                }
            } finally {
                fclose($output);
            }
            $size = filesize($assemblyPath);
            $sha = hash_file('sha256', $assemblyPath);
            if ($size !== $locked->expected_size || ($locked->expected_sha256 !== null && ! hash_equals($locked->expected_sha256, (string) $sha))) {
                @unlink($assemblyPath);
                throw ValidationException::withMessages(['upload' => 'Ukuran atau checksum akhir tidak sesuai.']);
            }
            $requirement = CompetitionRequirement::query()->where('competition_id', $locked->competition_id)->findOrFail($locked->competition_requirement_id);
            $member = $locked->registration_member_id === null ? null : $registration->members()->findOrFail($locked->registration_member_id);
            $document = $documents->finalize($registration, $requirement, $member, $assemblyPath, $locked->original_filename, $request->user()->id);
            @unlink($assemblyPath);
            $locked->forceFill(['status' => UploadSessionStatus::Completed, 'completed_at' => now()])->save();
            DB::afterCommit(function () use ($locked, $chunks, $disk): void {
                $locked->chunks()->delete();
                foreach ($chunks as $chunk) {
                    $disk->delete($chunk->storage_path);
                }
                $disk->deleteDirectory('.staging/'.$locked->id);
            });

            return $document;
        }, attempts: 3);

        return response()->json(['documentId' => $document->id, 'securityStatus' => $document->security_status, 'sha256' => $document->sha256], 201);
    }

    public function destroy(Request $request, Registration $registration, RegistrationUploadSession $uploadSession, PrivateDocumentStorage $privateStorage): JsonResponse
    {
        $this->authorizeSession($request, $registration, $uploadSession);
        $paths = DB::transaction(function () use ($registration, $uploadSession): Collection {
            $locked = RegistrationUploadSession::query()->where('registration_id', $registration->id)->lockForUpdate()->findOrFail($uploadSession->id);
            abort_if($locked->status === UploadSessionStatus::Completed, 409);
            $paths = $locked->chunks()->pluck('storage_path');
            $locked->chunks()->delete();
            $locked->forceFill(['status' => UploadSessionStatus::Cancelled])->save();

            return $paths;
        });
        $disk = $privateStorage->disk();
        $disk->delete($paths->all());
        $disk->deleteDirectory('.staging/'.$uploadSession->id);

        return response()->json(['cancelled' => true]);
    }

    private function authorizeSession(Request $request, Registration $registration, RegistrationUploadSession $session): void
    {
        abort_unless((int) $session->registration_id === (int) $registration->id
            && (int) $session->user_id === (int) $request->user()->id, 404);
        $this->authorize('update', $registration);
    }

    private function assertRegistrationAvailable(Registration $registration, RegistrationAvailability $availability): void
    {
        $result = $availability->forCompetition($registration->competition);
        if (! $result['available']) {
            throw ValidationException::withMessages(['registration' => $result['reason']]);
        }
    }

    private function assertActive(RegistrationUploadSession $session): void
    {
        abort_if($session->expires_at->isPast(), 410, 'Sesi upload telah kedaluwarsa.');
        abort_unless(in_array($session->status, [UploadSessionStatus::Initiated, UploadSessionStatus::Uploading, UploadSessionStatus::Finalizing], true), 409);
    }

    private function scopedMember(Registration $registration, CompetitionRequirement $requirement, ?int $memberId): ?RegistrationMember
    {
        if ($requirement->applies_to === RequirementScope::Registration) {
            if ($memberId !== null) {
                throw ValidationException::withMessages(['memberId' => 'Persyaratan ini berlaku untuk pendaftaran.']);
            }

            return null;
        }
        if ($memberId === null) {
            throw ValidationException::withMessages(['memberId' => 'Pilih pemilik dokumen.']);
        }
        $member = $registration->members()->findOrFail($memberId);
        $roles = match ($requirement->applies_to) {
            RequirementScope::Advisor => [MemberRole::Advisor],
            RequirementScope::Substitute => [MemberRole::Substitute],
            default => [MemberRole::Leader, MemberRole::Member],
        };
        if (! in_array($member->member_role, $roles, true)) {
            throw ValidationException::withMessages(['memberId' => 'Pemilik dokumen tidak sesuai persyaratan.']);
        }

        return $member;
    }

    private function effectiveChunkSize(): int
    {
        $configured = (int) config('document_uploads.chunk_size_kb', 5120) * 1024;
        $uploadLimit = $this->iniBytes((string) ini_get('upload_max_filesize'));
        $postLimit = $this->iniBytes((string) ini_get('post_max_size'));
        $runtimeLimit = min($uploadLimit ?: $configured, $postLimit ?: $configured);

        return max(256 * 1024, min($configured, (int) floor($runtimeLimit * 0.8)));
    }

    private function iniBytes(string $value): int
    {
        $value = trim($value);
        if ($value === '') {
            return 0;
        }
        $unit = strtolower(substr($value, -1));
        $number = (int) $value;

        return match ($unit) {
            'g' => $number * 1024 * 1024 * 1024,
            'm' => $number * 1024 * 1024,
            'k' => $number * 1024,
            default => $number,
        };
    }
}
