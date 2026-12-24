<?php

namespace Tests\Feature;

use App\Enums\DocumentSecurityStatus;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Enums\UploadSessionStatus;
use App\Models\CompetitionRequirement;
use App\Models\Registration;
use App\Models\RegistrationUploadSession;
use App\Models\User;
use App\Services\Documents\DocumentScanner;
use App\Services\RegistrationAvailability;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Mockery;
use Tests\Support\LegalFixtures;
use Tests\Support\SyntheticPdf;
use Tests\TestCase;

class RegistrationUploadSessionTest extends TestCase
{
    use DatabaseTransactions;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('participant-private');
        config(['document_uploads.chunk_size_kb' => 1]);

        $availability = Mockery::mock(RegistrationAvailability::class);
        $availability->shouldReceive('forCompetition')->andReturn([
            'available' => true,
            'status' => 'test fixture',
            'reason' => null,
        ]);
        $this->app->instance(RegistrationAvailability::class, $availability);
    }

    public function test_participant_can_initialize_resume_upload_chunks_retry_and_finalize_to_quarantine_when_scanner_is_unavailable(): void
    {
        [$user, $registration, $requirement] = $this->fixture();
        $contents = $this->pdfBytes(524288);
        $start = $this->createUploadSession($user, $registration, $requirement, $contents, hash('sha256', $contents));
        $sessionId = $start->json('id');
        $chunkSize = $start->json('chunkSize');

        $this->assertSame(2, $start->json('expectedChunks'));
        $this->assertSame(262144, $chunkSize);
        $session = RegistrationUploadSession::query()->findOrFail($sessionId);
        $this->assertSame(UploadSessionStatus::Initiated->value, $session->status->value);
        $this->assertTrue($registration->uploadSessions()->whereKey($sessionId)->exists());
        $this->assertSame((int) $registration->id, (int) $session->registration_id);
        $this->assertSame((int) $user->id, (int) $session->user_id);
        $this->actingAs($user)->getJson(route('participant.registrations.uploads.show', [$registration, $sessionId]))->assertOk();

        $this->assertChunk($user, $registration, $sessionId, 0, substr($contents, 0, $chunkSize))->assertOk();
        $resume = $this->actingAs($user)->getJson(route('participant.registrations.uploads.show', [$registration, $sessionId]))->assertOk();
        $this->assertSame([['index' => 0, 'size' => $chunkSize]], $resume->json('receivedChunks'));

        $tail = substr($contents, $chunkSize);
        $this->assertChunk($user, $registration, $sessionId, 1, $tail)->assertOk();
        $this->assertChunk($user, $registration, $sessionId, 1, $tail)->assertOk()->assertJsonPath('duplicate', true);

        $final = $this->actingAs($user)->postJson(route('participant.registrations.uploads.finalize', [$registration, $sessionId]))
            ->assertCreated()->assertJsonPath('securityStatus', DocumentSecurityStatus::Unavailable->value);

        $document = $registration->documents()->sole();
        $this->assertSame(DocumentSecurityStatus::Unavailable->value, $document->security_status);
        $this->assertStringStartsWith('.quarantine/registrations/', $document->file_path);
        $this->assertSame($document->id, $final->json('documentId'));
        $this->assertSame(UploadSessionStatus::Completed, RegistrationUploadSession::query()->findOrFail($sessionId)->status);
        $repeated = $this->actingAs($user)->postJson(route('participant.registrations.uploads.finalize', [$registration, $sessionId]))
            ->assertCreated();
        $this->assertSame($document->id, $repeated->json('documentId'));
        $this->assertDatabaseCount('registration_documents', 1);
        Storage::disk('participant-private')->assertExists($document->file_path);
        Storage::disk('participant-private')->assertMissing('.staging/'.$sessionId.'/chunks/0.part');
    }

    public function test_out_of_order_chunks_are_assembled_by_index_and_conflicting_retry_is_rejected(): void
    {
        [$user, $registration, $requirement] = $this->fixture();
        $contents = $this->pdfBytes(524288);
        $sessionId = $this->createUploadSession($user, $registration, $requirement, $contents)->json('id');

        $this->assertChunk($user, $registration, $sessionId, 1, substr($contents, 262144))->assertOk();
        $this->assertChunk($user, $registration, $sessionId, 0, substr($contents, 0, 262144))->assertOk();
        $this->assertChunk($user, $registration, $sessionId, 1, str_repeat('y', 262144))->assertUnprocessable();

        $this->actingAs($user)->postJson(route('participant.registrations.uploads.finalize', [$registration, $sessionId]))->assertCreated();
        $this->assertSame(hash('sha256', $contents), $registration->documents()->sole()->sha256);
    }

    public function test_chunk_rate_limit_does_not_block_upload_finalization(): void
    {
        [$user, $registration, $requirement] = $this->fixture();
        $scanner = Mockery::mock(DocumentScanner::class);
        $scanner->shouldReceive('isAvailable')->andReturn(true);
        $scanner->shouldReceive('inspect')->once()->andReturn(DocumentSecurityStatus::Clean);
        $this->app->instance(DocumentScanner::class, $scanner);

        $requirement->update(['maximum_file_size_kb' => 4096]);
        $chunkSize = 256 * 1024;
        $contents = $this->pdfBytes(12 * $chunkSize);
        $sessionId = $this->createUploadSession($user, $registration, $requirement, $contents)->json('id');

        for ($index = 0; $index < 12; $index++) {
            $this->assertChunk($user, $registration, $sessionId, $index, substr($contents, $index * $chunkSize, $chunkSize))->assertOk();
        }

        $response = $this->actingAs($user)->postJson(route('participant.registrations.uploads.finalize', [$registration, $sessionId]))
            ->assertCreated()
            ->assertJsonPath('securityStatus', DocumentSecurityStatus::Clean->value);

        $this->assertSame($response->json('sha256'), $registration->documents()->sole()->sha256);
        $this->assertSame(UploadSessionStatus::Completed, RegistrationUploadSession::query()->findOrFail($sessionId)->status);
    }

    public function test_scanner_flagged_upload_is_quarantined_and_cannot_be_downloaded(): void
    {
        [$user, $registration, $requirement] = $this->fixture();
        $scanner = Mockery::mock(DocumentScanner::class);
        $scanner->shouldReceive('isAvailable')->andReturn(true);
        $scanner->shouldReceive('inspect')->once()->andReturn(DocumentSecurityStatus::Quarantined);
        $this->app->instance(DocumentScanner::class, $scanner);
        $contents = $this->pdfBytes(1024);
        $sessionId = $this->createUploadSession($user, $registration, $requirement, $contents)->json('id');
        $this->assertChunk($user, $registration, $sessionId, 0, $contents)->assertOk();

        $response = $this->actingAs($user)->postJson(route('participant.registrations.uploads.finalize', [$registration, $sessionId]))
            ->assertCreated()->assertJsonPath('securityStatus', DocumentSecurityStatus::Quarantined->value);
        $document = $registration->documents()->sole();
        $this->assertSame(DocumentSecurityStatus::Quarantined->value, $document->security_status);
        $this->assertStringStartsWith('.quarantine/registrations/', $document->file_path);
        $this->assertSame($document->id, $response->json('documentId'));
        $this->actingAs($user)->get(route('participant.registrations.documents.download', [$registration, $document]))->assertStatus(423);
    }

    public function test_invalid_index_and_chunk_size_and_missing_chunks_are_rejected(): void
    {
        [$user, $registration, $requirement] = $this->fixture();
        $contents = $this->pdfBytes(2048);
        $sessionId = $this->createUploadSession($user, $registration, $requirement, $contents)->json('id');

        $this->assertChunk($user, $registration, $sessionId, 2, str_repeat('x', 1024))->assertUnprocessable();
        $this->assertChunk($user, $registration, $sessionId, 0, 'short')->assertUnprocessable();
        $this->actingAs($user)->postJson(route('participant.registrations.uploads.finalize', [$registration, $sessionId]))
            ->assertUnprocessable()->assertJsonValidationErrors('upload');
    }

    public function test_upload_session_is_private_to_its_participant(): void
    {
        [$owner, $registration, $requirement] = $this->fixture();
        $contents = $this->pdfBytes(1024);
        $sessionId = $this->createUploadSession($owner, $registration, $requirement, $contents)->json('id');
        $other = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($other);

        $this->actingAs($other)->getJson(route('participant.registrations.uploads.show', [$registration, $sessionId]))->assertNotFound();
        $this->assertChunk($other, $registration, $sessionId, 0, $contents)->assertNotFound();
    }

    public function test_participant_can_cancel_an_incomplete_upload_and_cleanup_is_complete(): void
    {
        [$user, $registration, $requirement] = $this->fixture();
        $contents = $this->pdfBytes(1024);
        $sessionId = $this->createUploadSession($user, $registration, $requirement, $contents)->json('id');
        $this->assertChunk($user, $registration, $sessionId, 0, $contents)->assertOk();

        $this->actingAs($user)->deleteJson(route('participant.registrations.uploads.destroy', [$registration, $sessionId]))
            ->assertOk()->assertJsonPath('cancelled', true);

        $this->assertSame(UploadSessionStatus::Cancelled, RegistrationUploadSession::query()->findOrFail($sessionId)->status);
        $this->assertDatabaseMissing('registration_upload_chunks', ['upload_session_id' => $sessionId]);
        Storage::disk('participant-private')->assertMissing('.staging/'.$sessionId.'/chunks/0.part');
        $this->actingAs($user)->postJson(route('participant.registrations.uploads.finalize', [$registration, $sessionId]))
            ->assertStatus(409);
    }

    public function test_requirement_size_limit_and_checksum_mismatch_are_enforced(): void
    {
        [$user, $registration, $requirement] = $this->fixture();
        $tooLarge = str_repeat('x', 2048 * 1024 + 1);
        $this->actingAs($user)->postJson(route('participant.registrations.uploads.store', $registration), [
            'requirementId' => $requirement->id,
            'fileName' => 'proposal.pdf',
            'fileSize' => strlen($tooLarge),
        ])->assertUnprocessable()->assertJsonValidationErrors('fileSize');

        $contents = $this->pdfBytes(1024);
        $sessionId = $this->createUploadSession($user, $registration, $requirement, $contents, str_repeat('a', 64))->json('id');
        $this->assertChunk($user, $registration, $sessionId, 0, $contents)->assertOk();
        $this->actingAs($user)->postJson(route('participant.registrations.uploads.finalize', [$registration, $sessionId]))
            ->assertUnprocessable()->assertJsonValidationErrors('upload');
        $this->assertDatabaseCount('registration_documents', 0);
    }

    public function test_multiple_active_uploads_can_progress_independently_and_expired_sessions_are_cleaned(): void
    {
        [$user, $registration, $requirement] = $this->fixture();
        $anotherRequirement = CompetitionRequirement::factory()->create([
            'competition_id' => $registration->competition_id,
            'type' => RequirementType::Document,
            'applies_to' => RequirementScope::Registration,
            'maximum_file_size_kb' => 2048,
            'allowed_mime_types' => ['application/pdf'],
        ]);
        $bytes = $this->pdfBytes(1024);
        $firstId = $this->createUploadSession($user, $registration, $requirement, $bytes)->json('id');
        $secondId = $this->createUploadSession($user, $registration, $anotherRequirement, $bytes)->json('id');
        $this->assertChunk($user, $registration, $firstId, 0, $bytes)->assertOk();
        $this->assertChunk($user, $registration, $secondId, 0, $bytes)->assertOk();

        $expired = $this->createUploadSession($user, $registration, $requirement, $bytes)->json('id');
        $expiredSession = RegistrationUploadSession::query()->findOrFail($expired);
        $this->assertChunk($user, $registration, $expired, 0, $bytes)->assertOk();
        $expiredSession->forceFill(['expires_at' => now()->subHour()])->save();
        $this->artisan('documents:cleanup-expired-uploads --execute')->assertSuccessful();

        $this->assertSame(UploadSessionStatus::Expired, $expiredSession->fresh()->status);
        $this->assertDatabaseMissing('registration_upload_chunks', ['upload_session_id' => $expired]);
        Storage::disk('participant-private')->assertMissing('.staging/'.$expired.'/chunks/0.part');
        $this->assertSame(UploadSessionStatus::Uploading, RegistrationUploadSession::query()->findOrFail($firstId)->status);
        $this->assertSame(UploadSessionStatus::Uploading, RegistrationUploadSession::query()->findOrFail($secondId)->status);
    }

    private function fixture(): array
    {
        $user = User::factory()->create(['email_verified_at' => now()]);
        LegalFixtures::accept($user);
        $registration = Registration::factory()->create(['user_id' => $user->id]);
        $requirement = CompetitionRequirement::factory()->create([
            'competition_id' => $registration->competition_id,
            'type' => RequirementType::Document,
            'applies_to' => RequirementScope::Registration,
            'maximum_file_size_kb' => 2048,
            'allowed_mime_types' => ['application/pdf'],
        ]);

        return [$user, $registration, $requirement];
    }

    private function createUploadSession(User $user, Registration $registration, CompetitionRequirement $requirement, string $contents, ?string $sha256 = null): TestResponse
    {
        $data = [
            'requirementId' => $requirement->id,
            'fileName' => 'proposal.pdf',
            'fileSize' => strlen($contents),
        ];
        if ($sha256 !== null) {
            $data['sha256'] = $sha256;
        }

        return $this->actingAs($user)->postJson(route('participant.registrations.uploads.store', $registration), $data)->assertCreated();
    }

    private function assertChunk(User $user, Registration $registration, string $sessionId, int $index, string $contents): TestResponse
    {
        $response = $this->actingAs($user)->withHeader('Accept', 'application/json')->put(route('participant.registrations.uploads.chunks.store', [$registration, $sessionId, $index]), [
            'file' => UploadedFile::fake()->createWithContent('chunk.bin', $contents),
        ]);

        return $response;
    }

    private function pdfBytes(int $size): string
    {
        $base = SyntheticPdf::bytes();

        return $size > strlen($base)
            ? SyntheticPdf::bytes($size - strlen($base) - 1)
            : $base;
    }
}
