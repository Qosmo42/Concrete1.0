<?php

namespace App\Http\Controllers\Shared;

use App\Http\Controllers\Controller;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Services\Documents\PrivateDocumentStorage;
use App\Services\RegistrationAvailability;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class PrivateRegistrationDocumentController extends Controller
{
    public function participantDownload(Registration $registration, RegistrationDocument $document, PrivateDocumentStorage $storage): BinaryFileResponse
    {
        $this->assertRelationship($registration, $document);
        $this->authorize('view', $document);

        return $this->download($document, $storage);
    }

    public function participantDestroy(Registration $registration, RegistrationDocument $document, RegistrationAvailability $availability, PrivateDocumentStorage $storage): RedirectResponse
    {
        $this->assertRelationship($registration, $document);
        $this->authorize('delete', $document);
        $registration->loadMissing('competition.event');
        $result = $availability->forCompetition($registration->competition);
        if (! $result['available']) {
            throw ValidationException::withMessages(['registration' => $result['reason']]);
        }

        $path = $document->file_path;
        DB::transaction(function () use ($registration, $document, $availability, $storage, $path): void {
            $competition = Competition::query()->with('event')->lockForUpdate()->findOrFail($registration->competition_id);
            $locked = Registration::query()->lockForUpdate()->findOrFail($registration->id);
            $this->authorize('delete', $document);
            $result = $availability->forCompetition($competition);
            if (! $result['available']) {
                throw ValidationException::withMessages(['registration' => $result['reason']]);
            }
            $lockedDocument = $locked->documents()->whereKey($document->id)->lockForUpdate()->firstOrFail();
            abort_if($lockedDocument->upload_status === 'removed', 404);
            $lockedDocument->forceFill(['upload_status' => 'removed', 'removed_at' => now()])->save();
            if (! $storage->disk()->delete($path)) {
                throw new RuntimeException('Private document deletion failed.');
            }
        }, attempts: 3);

        return back()->with('status', 'Dokumen berhasil dihapus.');
    }

    public function adminDownload(Request $request, Registration $registration, RegistrationDocument $document, PrivateDocumentStorage $storage): BinaryFileResponse
    {
        $this->assertRelationship($registration, $document);
        $this->authorize('view', $registration);
        $this->authorize('view', $document);
        $response = $this->download($document, $storage);
        $this->audit($request, $document, 'registration.document_downloaded');

        return $response;
    }

    public function adminPreview(Request $request, Registration $registration, RegistrationDocument $document, PrivateDocumentStorage $storage): BinaryFileResponse
    {
        $this->assertRelationship($registration, $document);
        $this->authorize('view', $registration);
        $this->authorize('view', $document);
        $response = $this->preview($document, $storage);
        $this->audit($request, $document, 'registration.document_previewed');

        return $response;
    }

    public function participantPreview(Registration $registration, RegistrationDocument $document, PrivateDocumentStorage $storage): BinaryFileResponse
    {
        $this->assertRelationship($registration, $document);
        $this->authorize('view', $document);

        return $this->preview($document, $storage);
    }

    private function preview(RegistrationDocument $document, PrivateDocumentStorage $storage): BinaryFileResponse
    {
        $path = $this->cleanPath($document, $storage);
        $size = filesize($path);
        abort_unless(is_int($size) && $size > 0 && $size === $document->file_size, 404);
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($path) ?: 'application/octet-stream';
        abort_unless($mime === $document->mime_type && in_array($mime, array_keys(config('document_uploads.mime_extensions', [])), true), 404);

        $headers = [
            'Content-Type' => $mime, 'Accept-Ranges' => 'bytes',
            'Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache',
            'X-Content-Type-Options' => 'nosniff', 'Referrer-Policy' => 'no-referrer',
            'Content-Security-Policy' => "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
        ];
        $response = response()->file($path, $headers);
        $response->setPrivate();
        $fallbackName = Str::ascii($document->original_filename) ?: 'document';
        $response->setContentDisposition('inline', $document->original_filename, $fallbackName);

        return $response;
    }

    private function assertRelationship(Registration $registration, RegistrationDocument $document): void
    {
        abort_unless($document->registration_id === $registration->id, 404);
    }

    private function cleanPath(RegistrationDocument $document, PrivateDocumentStorage $storage): string
    {
        abort_unless($document->security_status === 'clean' && $document->upload_status === 'uploaded', 423, 'Berkas belum lolos pemeriksaan keamanan.');
        abort_unless($document->disk === $storage->name() && $storage->disk()->exists($document->file_path), 404);

        return $storage->disk()->path($document->file_path);
    }

    private function download(RegistrationDocument $document, PrivateDocumentStorage $storage): BinaryFileResponse
    {
        $response = response()->download($this->cleanPath($document, $storage), $document->original_filename, [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
        $response->setPrivate();

        return $response;
    }

    private function audit(Request $request, RegistrationDocument $document, string $action): void
    {
        AdminAudit::create([
            'user_id' => $request->user()->id,
            'action' => $action,
            'subject_type' => RegistrationDocument::class,
            'subject_id' => $document->id,
        ]);
    }
}
