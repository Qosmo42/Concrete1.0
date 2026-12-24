<?php

use App\Models\LegalDocumentVersion;
use App\Models\ParticipantConsent;
use App\Models\TermsAcceptance;
use App\Models\User;
use App\Support\LegalDocument;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

uses(DatabaseTransactions::class);

it('publishes the complete supplied draft documents without declaring approval', function (): void {
    $this->get('/privacy-policy')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('public/Privacy')
        ->where('document.approved', false)
        ->where('document.version', '1.0')
        ->where('document.effectiveDate', 'Setelah disahkan oleh penyelenggara')
        ->has('document.sections', 19)
        ->where('document.sections.18.title', 'Hubungi Kami')
        ->where('document.sha256', hash_file('sha256', resource_path('legal/privacy-policy-v1.0.md'))));

    $this->get('/terms-of-service')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('public/Terms')
        ->where('document.approved', false)
        ->where('document.version', '1.0')
        ->has('document.sections', 29)
        ->where('document.sections.28.title', 'Penutup')
        ->where('document.sha256', hash_file('sha256', resource_path('legal/terms-of-service-v1.0.md'))));
});

it('strips raw HTML and unsafe links from approved markdown', function (): void {
    $document = app(LegalDocument::class)->present(
        'privacy',
        "# Uji\n\n### 1. Keamanan\n\n<script>alert('x')</script> [tautan](javascript:alert(1))",
        '2.0',
        '2027-01-01',
        true,
    );

    expect($document['approved'])->toBeTrue()
        ->and($document['sections'][0]['html'])->not->toContain('<script', 'href="javascript:');
});

it('refuses alteration of a published legal version', function (): void {
    $admin = User::factory()->admin()->withTwoFactor()->create();
    $document = LegalDocumentVersion::query()->where('type', 'privacy')->firstOrFail();
    $document->effective_date = now('Asia/Jakarta')->toDateString();
    $document->save();
    $document->publish($admin);
    DB::statement('SAVEPOINT legal_document_test');
    try {
        DB::table('legal_document_versions')->where('id', $document->id)->update(['content' => 'altered']);
        $this->fail('Published document was altered');
    } catch (QueryException) {
        DB::statement('ROLLBACK TO SAVEPOINT legal_document_test');
    }
    expect($document->fresh()->content)->not->toBe('altered');
});

it('preserves historical acceptance without accepting a new version automatically', function (): void {
    $user = User::factory()->create();
    ParticipantConsent::create(['user_id' => $user->id, 'privacy_policy_version' => 'historical-v0', 'accepted_at' => now()]);
    TermsAcceptance::create(['user_id' => $user->id, 'terms_version' => 'historical-v0', 'accepted_at' => now()]);

    $this->actingAs($user)->get('/privacy-policy')->assertOk();
    $this->get('/terms-of-service')->assertOk();

    $this->assertDatabaseCount('participant_consents', 1);
    $this->assertDatabaseCount('terms_acceptances', 1);
    $this->assertDatabaseHas('participant_consents', ['user_id' => $user->id, 'privacy_policy_version' => 'historical-v0', 'content_sha256' => null]);
    $this->assertDatabaseHas('terms_acceptances', ['user_id' => $user->id, 'terms_version' => 'historical-v0', 'content_sha256' => null]);
});
