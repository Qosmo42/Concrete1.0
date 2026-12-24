<?php

use App\Enums\RegistrationStatus;
use App\Models\AdminAudit;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use App\Services\Documents\PrivateDocumentStorage;
use App\Services\RegistrationAvailability;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\Support\LegalFixtures;
use Tests\Support\SyntheticPdf;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    Storage::fake('participant-private');
});

it('keeps private downloads behind ownership, confirmed admin two-factor, clean status, and relationship checks', function (): void {
    $owner = User::factory()->create();
    LegalFixtures::accept($owner);
    $other = User::factory()->create();
    LegalFixtures::accept($other);
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $unconfirmedAdmin = User::factory()->admin()->create();
    $registration = Registration::factory()->create(['user_id' => $owner->id]);
    $otherRegistration = Registration::factory()->create(['user_id' => $owner->id]);
    $bytes = SyntheticPdf::bytes();
    $document = RegistrationDocument::factory()->create([
        'registration_id' => $registration->id,
        'file_size' => strlen($bytes),
    ]);
    Storage::disk('participant-private')->put($document->file_path, $bytes);

    $participantUrl = route('participant.registrations.documents.download', [$registration, $document]);
    $participantPreviewUrl = route('participant.registrations.documents.preview', [$registration, $document]);
    $adminUrl = route('admin.registrations.documents.download', [$registration, $document]);
    $this->get($participantUrl)->assertRedirect(route('login'));
    $this->actingAs($other)->get($participantUrl)->assertForbidden();
    $this->actingAs($owner)->get(route('participant.registrations.documents.download', [$otherRegistration, $document]))->assertNotFound();
    $download = $this->actingAs($owner)->get($participantUrl)->assertDownload($document->original_filename);
    $this->actingAs($other)->get($participantPreviewUrl)->assertForbidden();
    $participantPreview = $this->actingAs($owner)->get($participantPreviewUrl)->assertOk();
    expect($participantPreview->baseResponse->headers->get('Cache-Control'))->toContain('private')->toContain('no-store');
    expect($download->baseResponse->headers->get('Cache-Control'))->toContain('private')->toContain('no-store')->not->toContain('public');
    $this->actingAs($owner)->get($adminUrl)->assertForbidden();
    $this->actingAs($unconfirmedAdmin)->get($adminUrl)->assertRedirect(route('security.edit'));
    $this->actingAs($admin)->get(route('admin.registrations.documents.download', [$otherRegistration, $document]))->assertNotFound();
    $this->actingAs($admin)->get($adminUrl)->assertDownload($document->original_filename);
    expect(AdminAudit::query()->where('action', 'registration.document_downloaded')->where('subject_id', $document->id)->count())->toBe(1);
    $preview = $this->actingAs($admin)->get(route('admin.registrations.documents.preview', [$registration, $document]))->assertOk();
    expect($preview->baseResponse->headers->get('Cache-Control'))->toContain('private')->toContain('no-store')->not->toContain('public');
    expect(AdminAudit::query()->where('action', 'registration.document_previewed')->where('subject_id', $document->id)->count())->toBe(1);

    $document->forceFill(['security_status' => 'unavailable'])->save();
    $this->actingAs($owner)->get($participantUrl)->assertStatus(423);
    $this->actingAs($owner)->get($participantPreviewUrl)->assertStatus(423);
    $this->actingAs($admin)->get($adminUrl)->assertStatus(423);
});

it('blocks document deletion outside owned draft or active revision and deletes the private file for an allowed draft', function (): void {
    $owner = User::factory()->create();
    LegalFixtures::accept($owner);
    $other = User::factory()->create();
    LegalFixtures::accept($other);
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $registration = Registration::factory()->create(['user_id' => $owner->id]);
    $otherRegistration = Registration::factory()->create(['user_id' => $owner->id]);
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id]);
    Storage::disk('participant-private')->put($document->file_path, SyntheticPdf::bytes());
    $url = route('participant.registrations.documents.destroy', [$registration, $document]);

    $this->delete($url)->assertRedirect(route('login'));
    $this->actingAs($other)->delete($url)->assertForbidden();
    $this->actingAs($admin)->delete($url)->assertForbidden();
    $this->actingAs($owner)->delete(route('participant.registrations.documents.destroy', [$otherRegistration, $document]))->assertNotFound();

    $registration->forceFill(['status' => RegistrationStatus::Submitted, 'submitted_at' => now()])->save();
    $this->actingAs($owner)->delete($url)->assertForbidden();
    $registration->forceFill(['status' => RegistrationStatus::RevisionRequired, 'reviewed_by' => $admin->id, 'reviewed_at' => now(), 'review_notes' => 'Perbaiki dokumen.'])->save();
    $registration->competition->forceFill(['revision_deadline_at' => now()->subSecond()])->save();
    $this->actingAs($owner)->delete($url)->assertForbidden();
    Storage::disk('participant-private')->assertExists($document->file_path);

    $registration->forceFill(['status' => RegistrationStatus::Draft, 'submitted_at' => null, 'reviewed_by' => null, 'reviewed_at' => null, 'review_notes' => null])->save();
    $availability = Mockery::mock(RegistrationAvailability::class);
    $availability->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'test', 'reason' => null]);
    app()->instance(RegistrationAvailability::class, $availability);

    $this->actingAs($owner)->delete($url)->assertRedirect();
    expect($document->fresh()->upload_status)->toBe('removed');
    Storage::disk('participant-private')->assertMissing($document->file_path);
});

it('rolls back document removal metadata when private file deletion fails', function (): void {
    $owner = User::factory()->create();
    LegalFixtures::accept($owner);
    $registration = Registration::factory()->create(['user_id' => $owner->id]);
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id]);
    $availability = Mockery::mock(RegistrationAvailability::class);
    $availability->shouldReceive('forCompetition')->andReturn(['available' => true, 'status' => 'test', 'reason' => null]);
    app()->instance(RegistrationAvailability::class, $availability);

    $disk = Mockery::mock(FilesystemAdapter::class);
    $disk->shouldReceive('delete')->once()->with($document->file_path)->andReturn(false);
    $storage = Mockery::mock(PrivateDocumentStorage::class);
    $storage->shouldReceive('disk')->once()->andReturn($disk);
    app()->instance(PrivateDocumentStorage::class, $storage);

    $this->actingAs($owner)
        ->delete(route('participant.registrations.documents.destroy', [$registration, $document]))
        ->assertStatus(500);
    expect($document->fresh()->upload_status)->toBe('uploaded');
    expect($document->fresh()->removed_at)->toBeNull();
});
