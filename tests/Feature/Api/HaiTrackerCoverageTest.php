<?php

namespace Tests\Feature\Api;

use App\Models\ProgramMember;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

class HaiTrackerCoverageTest extends HaiApiTestCase
{
    public function test_weight_list_sorts_paginates_and_serializes_owned_values(): void
    {
        $member = $this->member();
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms', 'progress_data');
        $old = $this->insert('weight_entries', ['program_member_id' => $member->id,
            'measured_on' => '2026-11-01', 'weight_kg' => 83, 'created_at' => now()]);
        $latest = null;
        for ($i = 0; $i < 25; $i++) {
            $latest = $this->insert('weight_entries', ['program_member_id' => $member->id,
                'measured_on' => \Carbon\CarbonImmutable::parse('2026-11-03')->addDays($i)->toDateString(), 'weight_kg' => 71.25, 'created_at' => now()]);
        }
        $foreign = $this->insert('weight_entries', ['program_member_id' => $peer->id,
            'measured_on' => '2026-11-28', 'weight_kg' => 90, 'created_at' => now()]);
        $route = $this->tracker($member, 'weights');
        $this->getJson($route)->assertUnauthorized();
        $this->actingAs($member->user)->getJson($route)->assertOk()->assertJsonCount(25, 'data')
            ->assertJsonPath('data.0', ['id' => $latest->public_id, 'measured_on' => '2026-11-27', 'weight_kg' => 71.25])
            ->assertJsonMissing(['id' => $foreign->public_id]);
        $this->getJson("$route?page=2")->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $old->public_id)->assertJsonPath('data.0.weight_kg', 83);
    }

    public function test_weight_write_rejects_foreign_membership_and_validates_dates_and_decimal_bounds(): void
    {
        $member = $this->member();
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms', 'progress_data');
        $route = $this->tracker($member, 'weights');
        $date = '2026-11-28';

        $this->actingAs($member->user)->postJson($this->tracker($peer, 'weights'), ['measured_on' => $date, 'weight_kg' => 50])
            ->assertNotFound();
        $this->postJson($route, ['measured_on' => '2026-11-31', 'weight_kg' => '5.001'])
            ->assertUnprocessable()->assertJsonValidationErrors(['measured_on', 'weight_kg']);
        foreach ([0, 10000] as $weight) {
            $this->postJson($route, ['measured_on' => $date, 'weight_kg' => $weight])
                ->assertUnprocessable()->assertJsonValidationErrors('weight_kg');
        }
        $this->assertDatabaseCount('weight_entries', 0);
        foreach (['0.01', '9999.99'] as $weight) {
            $data = ['measured_on' => $date, 'weight_kg' => $weight];
            $response = $this->postJson($route, $data + ['program_member_id' => $peer->public_id])->assertCreated()
                ->assertJsonPath('data.weight_kg', $weight)->assertJsonPath('data.measured_on', $date);
            $this->assertDatabaseHas('weight_entries', ['public_id' => $response->json('data.id'),
                'program_member_id' => $member->id] + $data);
            $this->travel(1)->day();
            $date = \Carbon\CarbonImmutable::today('Asia/Jakarta')->toDateString();
        }
        $this->assertDatabaseMissing('weight_entries', ['program_member_id' => $peer->id]);
    }

    public function test_activity_write_and_list_enforce_roles_validation_and_owned_optional_fields(): void
    {
        $member = $this->member();
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms', 'progress_data');
        $route = $this->tracker($member, 'activities');
        $foreign = $this->tracker($peer, 'activities');
        $data = ['activity_type' => 'walking', 'activity_date' => '2026-11-20'];
        $this->postJson($route, $data)->assertUnauthorized();
        $this->actingAs($this->admin())->postJson($route, $data)->assertForbidden();
        $this->actingAs($member->user)->getJson($foreign)->assertNotFound();
        $this->postJson($foreign, $data)->assertNotFound();
        $this->postJson($route, ['activity_type' => 'invalid', 'activity_date' => 'wrong', 'duration_minutes' => 65536, 'notes' => []])
            ->assertUnprocessable()->assertJsonValidationErrors(['activity_type', 'activity_date', 'duration_minutes', 'notes']);
        $this->assertDatabaseCount('activity_logs', 0);
        $new = ['activity_type' => 'gym', 'activity_date' => '2026-11-27', 'duration_minutes' => 40, 'notes' => 'Owned notes'];
        $recent = $this->postJson($route, $new)->assertCreated()->json('data.id');
        $old = $this->postJson($route, $data)->assertCreated()->json('data.id');
        $this->assertDatabaseHas('activity_logs', ['public_id' => $recent, 'program_member_id' => $member->id] + $new);
        $this->assertDatabaseHas('activity_logs', ['public_id' => $old, 'program_member_id' => $member->id,
            'duration_minutes' => null, 'notes' => null] + $data);
        $this->consent($peer, 'program_terms', 'progress_data');
        $this->actingAs($peer->user)->postJson($foreign, $new)->assertCreated();
        $this->actingAs($member->user)->getJson($route)->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0', ['id' => $recent] + $new)
            ->assertJsonPath('data.1', ['id' => $old] + $data + ['duration_minutes' => null, 'notes' => null]);
    }

    public function test_photo_list_is_owned_paginated_and_emits_only_public_metadata_and_signed_url(): void
    {
        Storage::fake('local');
        $member = $this->member();
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms', 'progress_data');
        $route = $this->tracker($member, 'photos');
        $this->actingAs($member->user)->getJson($route)->assertOk()->assertJsonPath('data', []);
        $this->getJson($this->tracker($peer, 'photos'))->assertNotFound();
        $old = $this->photo($member, '2026-11-01');
        $recent = null;
        for ($i = 0; $i < 25; $i++) {
            $recent = $this->photo($member, '2026-11-27', 'side');
        }
        $foreign = $this->photo($peer, '2026-11-28');

        $response = $this->getJson($route)->assertOk()->assertJsonCount(25, 'data')
            ->assertJsonPath('data.0.id', $recent->public_id)->assertJsonPath('data.0.angle', 'side')
            ->assertJsonPath('data.0.captured_on', '2026-11-27')->assertJsonMissing(['id' => $foreign->public_id]);
        $this->assertEqualsCanonicalizing(['id', 'captured_on', 'angle', 'download_url'], array_keys($response->json('data.0')));
        $this->assertStringNotContainsString($recent->private_file_key, $response->getContent());
        $this->assertEquals(URL::temporarySignedRoute('member.progress-photos.download', now()->addMinutes(5),
            ['membership' => $member->public_id, 'photo' => $recent->public_id]), $response->json('data.0.download_url'));
        $this->getJson("$route?page=2")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $old->public_id);
        $this->getJson($response->json('data.0.download_url'))->assertNotFound();
    }

    public function test_photo_write_denies_other_roles_and_members_and_cleans_file_after_database_failure(): void
    {
        $disk = Storage::fake('local');
        $member = $this->member();
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms', 'progress_data');
        $route = $this->tracker($member, 'photos');
        $data = fn () => ['captured_on' => '2026-11-27', 'angle' => 'front', 'photo' => $this->png()];

        $this->postJson($route, $data())->assertUnauthorized();
        $this->actingAs($this->admin())->postJson($route, $data())->assertForbidden();
        $this->actingAs($member->user)->postJson($this->tracker($peer, 'photos'), $data())->assertNotFound();
        $this->assertSame([], $disk->allFiles());

        $this->rejectDatabaseInsert('fail_progress_photo', 'progress_photos');
        $this->postJson($route, $data())->assertInternalServerError();
        $this->assertDatabaseCount('progress_photos', 0);
        $this->assertSame([], $disk->allFiles());
    }

    private function tracker(ProgramMember $member, string $resource): string
    {
        return "/api/member/programs/{$member->public_id}/{$resource}";
    }

    private function photo(ProgramMember $member, string $date, string $angle = 'front'): object
    {
        return $this->insert('progress_photos', ['program_member_id' => $member->id,
            'captured_on' => $date, 'angle' => $angle, 'private_file_key' => 'progress-photos/private-fixture.png',
            'uploaded_at' => now()]);
    }
}
