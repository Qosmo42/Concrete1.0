<?php

namespace Tests\Feature\Api;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class HaiRegistrationConsentTest extends HaiApiTestCase
{
    private function payload(): array
    {
        return [
            'name' => 'Consent Fixture', 'email' => 'consent@example.test', 'phone' => '081234567890',
            'password' => 'SyntheticPassword123!', 'password_confirmation' => 'SyntheticPassword123!',
            'gender' => 'female', 'initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50',
            'consents' => [
                'program_terms' => ['version' => 'v1', 'accepted' => true],
                'progress_data' => ['version' => 'v1', 'accepted' => true],
            ],
        ];
    }

    public function test_both_explicit_acceptances_are_required_before_any_writes(): void
    {
        foreach (['program_terms', 'progress_data'] as $type) {
            foreach ([false, null] as $accepted) {
                $payload = $this->payload();
                $payload['consents'][$type]['accepted'] = $accepted;
                $this->postJson('/api/registration', $payload)->assertUnprocessable()
                    ->assertJsonValidationErrors("consents.{$type}.accepted");
            }
        }
        $this->assertDatabaseMissing('users', ['email' => 'consent@example.test']);
        $this->assertDatabaseEmpty('user_consents');
        $this->assertGuest();
    }

    public function test_stale_version_does_not_create_an_account(): void
    {
        $payload = $this->payload();
        $payload['consents']['progress_data']['version'] = 'old';
        $this->postJson('/api/registration', $payload)->assertConflict();
        $this->assertDatabaseMissing('users', ['email' => 'consent@example.test']);
        $this->assertDatabaseEmpty('user_consents');
        $this->assertGuest();
    }

    public function test_registration_logs_in_rotates_session_and_saves_consent_metadata(): void
    {
        config(['hai.registration' => []]);
        $this->getJson('/api/csrf-cookie')->assertNoContent();
        $session = session()->getId();
        $token = session()->token();
        $this->postJson('/api/registration', $this->payload())->assertCreated();

        $user = User::query()->where('email', 'consent@example.test')->sole();
        $this->assertAuthenticatedAs($user, 'web');
        $this->assertNotSame($session, session()->getId());
        $this->assertNotSame($token, session()->token());
        $this->assertSame($user->auth_version, session()->get('auth_version'));
        $this->getJson('/api/me')->assertOk()->assertJsonPath('data.role', 'member');
        $this->assertDatabaseCount('user_consents', 2);
        foreach (['program_terms', 'progress_data'] as $type) {
            $consent = DB::table('user_consents')->where('user_id', $user->id)->where('consent_type', $type)->sole();
            $this->assertSame('v1', $consent->policy_version);
            $this->assertNotNull($consent->accepted_at);
            $this->assertNull($consent->withdrawn_at);
        }
        $context = $this->getJson('/api/member/consents')->assertOk()->json('data');
        $this->assertSame(config('consent_documents.program_terms'), collect($context)->firstWhere('type', 'program_terms')['document']);
    }
}
