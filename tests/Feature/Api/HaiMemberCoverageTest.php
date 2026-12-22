<?php

namespace Tests\Feature\Api;

use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class HaiMemberCoverageTest extends HaiApiTestCase
{
    public function test_a_live_session_loses_member_access_after_suspension_and_cannot_be_replayed_after_logout(): void
    {
        $member = $this->member();
        $cookieName = config('session.cookie');
        $this->deleteJson('/api/session')->assertUnauthorized();
        $login = $this->postJson('/api/login', ['email' => $member->user->email, 'password' => 'password'])->assertOk();
        $cookie = $login->getCookie($cookieName)->getValue();
        $token = $this->app['session']->token();

        $this->withCredentials()->withCookie($cookieName, $cookie);
        Auth::forgetGuards();
        $this->getJson('/api/me')->assertOk();
        $member->update(['status' => 'suspended']);
        Auth::forgetGuards();
        $this->getJson('/api/me')->assertForbidden();

        $this->enableCsrf();
        $this->deleteJson('/api/session')->assertStatus(419);
        $this->deleteJson('/api/session', [], ['X-CSRF-TOKEN' => $token])->assertNoContent();
        $this->assertNotSame($token, $this->app['session']->token());
        Auth::forgetGuards();
        $this->getJson('/api/me')->assertUnauthorized();
    }

    public function test_member_profile_whitelists_fields_checks_role_and_validates_csrf_and_boundaries(): void
    {
        $route = '/api/member/profile';
        $member = $this->member();
        $user = $member->user;
        $this->getJson($route)->assertUnauthorized();
        $this->patchJson($route)->assertUnauthorized();
        $this->actingAs($this->admin())->getJson($route)->assertForbidden();
        $this->patchJson($route)->assertForbidden();

        $this->actingAs($user)->getJson($route)->assertOk()->assertExactJson(['data' => [
            'id' => $user->public_id, 'name' => $user->name, 'email' => $user->email,
            'display_name' => null, 'phone' => null, 'gender' => 'male', 'instagram_handle' => null, 'tiktok_handle' => null,
        ]]);
        $this->patchJson($route, [
            'name' => str_repeat('a', 256), 'display_name' => str_repeat('a', 256),
            'phone' => str_repeat('1', 33), 'instagram_handle' => ['invalid'], 'tiktok_handle' => str_repeat('a', 65),
        ])->assertUnprocessable()->assertJsonValidationErrors(['name', 'display_name', 'phone', 'instagram_handle', 'tiktok_handle']);
        $this->patchJson($route, ['name' => ''])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->assertSame($user->name, $user->fresh()->name);

        $this->enableCsrf();
        $this->patchJson($route, ['name' => 'Should fail'])->assertStatus(419);
        $this->withSession(['_token' => 'profile-token'])->patchJson($route, [
            'name' => 'KOL Fixture', 'display_name' => '', 'instagram_handle' => str_repeat('a', 64),
        ], ['X-CSRF-TOKEN' => 'profile-token'])->assertOk()->assertJsonPath('data.display_name', null)
            ->assertJsonPath('data.phone', null)->assertJsonPath('data.instagram_handle', str_repeat('a', 64));
        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'KOL Fixture', 'display_name' => null, 'phone' => null]);
    }

    public function test_profile_phone_and_gender_update_uses_own_account_and_canonical_unique_phone(): void
    {
        $owner = $this->member();
        $peer = $this->member($owner->program);
        $user = $owner->user;
        $user->forceFill(['phone' => '+6281111111111', 'phone_e164' => '+6281111111111', 'phone_verified_at' => now()])->save();
        $peer->user->forceFill(['phone' => '+6289876543210', 'phone_e164' => '+6289876543210'])->save();
        $version = $user->auth_version;
        $route = '/api/member/profile';
        $this->actingAs($user)->patchJson($route, ['phone' => '0898-7654-3210'])->assertUnprocessable()
            ->assertJsonValidationErrors('phone');
        $this->patchJson($route, ['phone' => 'invalid'])->assertUnprocessable()->assertJsonValidationErrors('phone');
        $this->patchJson($route, ['gender' => 'invalid'])->assertUnprocessable()->assertJsonValidationErrors('gender');
        $this->patchJson($route, ['gender' => null])->assertUnprocessable()->assertJsonValidationErrors('gender');
        $this->patchJson($route, ['gender' => ''])->assertUnprocessable()->assertJsonValidationErrors('gender');
        DB::table('program_members')->where('id', $owner->id)->update(['initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50']);
        DB::table('kol_registrations')->insert(['user_id' => $user->id, 'program_member_id' => $owner->id,
            'initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50', 'created_at' => now()]);
        foreach (['initial_weight_kg' => '70.00', 'initial_height_cm' => null] as $field => $value) {
            $this->patchJson($route, [$field => $value])->assertUnprocessable()->assertJsonValidationErrors($field);
        }
        $this->patchJson($route, ['name' => 'Updated Member', 'phone' => '0812-3456-7890', 'gender' => 'female',
            'instagram_handle' => 'updated_ig', 'tiktok_handle' => 'updated_tt',
            'role' => 'operational_admin', 'status' => 'inactive', 'points' => 999, 'user_id' => $peer->user->public_id])
            ->assertOk()->assertJsonPath('data.phone', '+6281234567890')->assertJsonPath('data.gender', 'female');
        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'Updated Member', 'phone_e164' => '+6281234567890',
            'phone_verified_at' => null, 'auth_version' => $version + 1, 'gender' => 'female', 'role' => 'member', 'status' => 'active']);
        $this->assertDatabaseHas('users', ['id' => $peer->user_id, 'name' => $peer->user->name, 'phone_e164' => '+6289876543210']);
        $this->assertDatabaseHas('users', ['id' => $peer->user_id, 'gender' => 'male', 'instagram_handle' => null, 'tiktok_handle' => null]);
        $this->assertDatabaseHas('program_members', ['id' => $owner->id, 'initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50']);
        $this->assertDatabaseHas('kol_registrations', ['user_id' => $user->id, 'initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50']);
        $this->getJson($route)->assertOk()->assertJsonPath('data.gender', 'female')->assertJsonPath('data.name', 'Updated Member')
            ->assertJsonPath('data.instagram_handle', 'updated_ig')->assertJsonPath('data.tiktok_handle', 'updated_tt');
        $this->patchJson($route, ['phone' => '6281234567890', 'gender' => 'male'])->assertOk()
            ->assertJsonPath('data.gender', 'male');
        $this->getJson($route)->assertOk()->assertJsonPath('data.gender', 'male');
        Auth::logout();
        Auth::forgetGuards();
        $this->postJson('/api/login', ['email' => $user->email, 'password' => 'password'])->assertOk();
        $this->getJson($route)->assertOk()->assertJsonPath('data.gender', 'male')
            ->assertJsonPath('data.instagram_handle', 'updated_ig')->assertJsonPath('data.tiktok_handle', 'updated_tt');
        $this->assertSame($version + 1, $user->fresh()->auth_version);
        $this->assertDatabaseHas('audit_logs', ['actor_id' => $user->id, 'entity_id' => $user->id,
            'action' => 'account.profile_updated']);
    }

    public function test_consent_endpoints_handle_unconfigured_and_unknown_types_and_allow_reacceptance(): void
    {
        $member = $this->member();
        $peer = $this->member($member->program);
        $base = '/api/member/consents';
        $display = "$base/progress_data";
        $payload = ['accepted' => true, 'version' => 'v1'];

        $this->deleteJson($display)->assertUnauthorized();
        $this->actingAs($this->admin())->deleteJson($display)->assertForbidden();
        $this->actingAs($member->user);
        $policies = config('hai.policies');
        config(['hai.policies' => []]);
        $this->getJson($base)->assertOk()->assertExactJson(['data' => []]);
        $this->postJson("$base/progress_data", $payload)->assertServiceUnavailable();
        $this->postJson("$base/unknown", $payload)->assertNotFound();
        $this->assertDatabaseCount('user_consents', 0);

        config(['hai.policies' => $policies]);
        $this->postJson("$base/progress_data", $payload)->assertNoContent();
        $this->assertDatabaseHas('user_consents', ['user_id' => $member->user_id, 'consent_type' => 'progress_data',
            'policy_version' => 'v1', 'withdrawn_at' => null]);
        $this->consent($peer, 'progress_data');
        $this->postJson("$base/leaderboard_display", $payload)->assertNotFound();
        $this->deleteJson("$base/leaderboard_display")->assertNotFound();
        $this->postJson($display, $payload)->assertNoContent();
        $this->deleteJson($display)->assertNoContent();
        $where = ['user_id' => $member->user_id, 'consent_type' => 'progress_data', 'policy_version' => 'v1'];
        $withdrawn = DB::table('user_consents')->where($where)->value('withdrawn_at');
        $this->assertNotNull($withdrawn);
        $this->getJson($base)->assertOk()->assertJsonFragment(['type' => 'progress_data', 'accepted' => false]);
        $this->travel(1)->minute();
        $this->deleteJson($display)->assertNoContent();
        $this->postJson($display, $payload)->assertNoContent();
        $this->postJson($display, $payload)->assertNoContent();
        $this->getJson($base)->assertOk()->assertJsonFragment(['type' => 'progress_data', 'accepted' => true])
            ->assertJsonMissing(['type' => 'leaderboard_display']);
        $this->assertDatabaseHas('user_consents', $where + ['withdrawn_at' => $withdrawn]);
        $this->assertDatabaseHas('user_consents', $where + ['withdrawn_at' => null]);
        $this->assertDatabaseHas('user_consents', ['user_id' => $peer->user_id, 'consent_type' => 'progress_data',
            'policy_version' => 'v1', 'withdrawn_at' => null]);
        $this->assertDatabaseCount('user_consents', 3);
    }

    public function test_program_history_lists_own_memberships_in_order_across_statuses(): void
    {
        $own = $this->member();
        $peer = $this->member($own->program);
        $invited = $this->member(attributes: ['status' => 'invited'], user: $own->user);
        $closed = $this->member(attributes: ['status' => 'completed'], user: $own->user);
        $response = $this->actingAs($own->user)->getJson('/api/member/programs')->assertOk()->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.id', $closed->public_id)->assertJsonPath('data.0.status', 'completed')
            ->assertJsonPath('data.1.id', $invited->public_id)->assertJsonPath('data.1.status', 'invited')
            ->assertJsonPath('data.2.id', $own->public_id)->assertJsonPath('data.2.program.id', $own->program->public_id)
            ->assertJsonMissing(['id' => $peer->public_id]);
        $this->assertEqualsCanonicalizing(['id', 'program_id', 'program', 'status', 'start_date', 'end_date', 'joined_at', 'onboarding_pending', 'self_registered'],
            array_keys($response->json('data.0')));
        $response->assertJsonPath('data.0.onboarding_pending', false)->assertJsonPath('data.0.self_registered', false);
    }

    public function test_checkin_refuses_foreign_membership_and_prestart_and_rolls_back_overlapping_rules(): void
    {
        config(['hai.checkins_enabled' => true]);
        $member = $this->member();
        $peer = $this->member($member->program);
        $future = $this->member(attributes: ['start_date' => '2026-11-29'], user: $member->user);
        $this->consent($member, 'program_terms');
        $url = fn ($id) => "/api/member/programs/{$id}/checkins";
        $this->actingAs($member->user)->postJson($url($peer->public_id))->assertNotFound();
        $this->postJson($url($future->public_id))->assertConflict();
        $rules = ['event_type' => 'daily_checkin', 'points' => 5, 'is_active' => true];
        DB::table('point_rules')->insert([
            $rules + ['effective_from' => '2026-11-01 00:00:00'],
            $rules + ['effective_from' => '2026-11-15 00:00:00'],
        ]);
        $this->postJson($url($member->public_id))->assertServiceUnavailable();
        $this->assertDatabaseCount('daily_checkins', 0);
        $this->assertDatabaseCount('point_transactions', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_agreements_require_member_role_and_paginate_private_metadata(): void
    {
        $member = $this->member();
        $this->consent($member, 'program_terms');
        $route = "/api/member/programs/{$member->public_id}/agreements";
        $this->getJson($route)->assertUnauthorized();
        $this->actingAs($this->admin())->getJson($route)->assertForbidden();
        $this->actingAs($member->user)->getJson($route)->assertOk()->assertJsonPath('data', []);
        for ($i = 1; $i <= 26; $i++) {
            DB::table('agreements')->insert(['program_member_id' => $member->id,
                'private_file_key' => "agreements/private-{$i}.pdf", 'document_version' => "v{$i}", 'status' => 'pending']);
        }
        $this->getJson($route)->assertOk()->assertJsonCount(25, 'data')->assertJsonPath('data.0.document_version', 'v26')
            ->assertJsonMissingPath('data.0.private_file_key');
        $this->getJson("$route?page=2")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.document_version', 'v1');
    }

    private function enableCsrf(): void
    {
        $this->app->bind(PreventRequestForgery::class, fn ($app) => new class($app, $app['encrypter']) extends PreventRequestForgery
        {
            protected function runningUnitTests(): bool
            {
                return false;
            }
        });
    }
}
