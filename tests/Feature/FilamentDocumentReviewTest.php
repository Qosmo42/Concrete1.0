<?php

use App\Actions\Registrations\ReviewDocument;
use App\Filament\Admin\Resources\RegistrationResource\Pages\ViewRegistration;
use App\Filament\Admin\Resources\RegistrationResource\RelationManagers\DocumentsRelationManager;
use App\Models\AdminAudit;
use App\Models\Registration;
use App\Models\RegistrationDocument;
use App\Models\User;
use Filament\Facades\Filament;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(RefreshDatabase::class);

it('reviews a clean document through the Filament relation manager and records the audit', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $registration = Registration::factory()->create();
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id]);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)
        ->test(DocumentsRelationManager::class, ['ownerRecord' => $registration, 'pageClass' => ViewRegistration::class])
        ->assertTableActionVisible('preview', $document)
        ->callTableAction('review', $document, ['status' => 'accepted', 'notes' => 'Dokumen sesuai.']);

    expect($document->fresh()->review_status)->toBe('accepted');
    expect($document->fresh()->reviewed_by)->toBe($admin->id);
    expect(AdminAudit::query()->where('action', 'registration.document_review_accepted')->where('subject_id', $document->id)->exists())->toBeTrue();
});

it('rejects document review when the scanner has not cleared the file or admin 2FA is missing', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create(['email_verified_at' => now()]);
    $registration = Registration::factory()->create();
    $document = RegistrationDocument::factory()->create(['registration_id' => $registration->id, 'security_status' => 'pending']);

    Filament::setCurrentPanel(Filament::getPanel('admin'));
    Livewire::actingAs($admin)
        ->test(DocumentsRelationManager::class, ['ownerRecord' => $registration, 'pageClass' => ViewRegistration::class])
        ->assertTableActionHidden('preview', $document)
        ->assertTableActionHidden('review', $document);

    expect(fn () => app(ReviewDocument::class)->execute($admin, $registration, $document, 'accepted', null))
        ->toThrow(HttpException::class);

    $unconfirmedAdmin = User::factory()->admin()->create(['email_verified_at' => now()]);
    expect(fn () => app(ReviewDocument::class)->execute($unconfirmedAdmin, $registration, $document, 'accepted', null))
        ->toThrow(HttpException::class);
    expect($document->fresh()->review_status)->toBe('pending');
});
