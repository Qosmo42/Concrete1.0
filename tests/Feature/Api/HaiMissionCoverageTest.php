<?php

namespace Tests\Feature\Api;

use App\Models\Program;
use App\Models\ProgramMember;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;

class HaiMissionCoverageTest extends HaiApiTestCase
{
    public function test_member_mission_download_requires_owner_valid_signature_matching_ancestry_and_present_file(): void
    {
        $disk = Storage::fake('local');
        $owner = $this->member();
        $peer = $this->member($owner->program);
        $this->consent($owner, 'program_terms');
        $this->consent($peer, 'program_terms');
        $assignment = $this->assignment($owner, status: 'submitted');
        $otherAssignment = $this->assignment($owner, status: 'submitted');
        $submission = $this->submission($assignment);
        $asset = $this->asset($submission);
        $disk->put($asset->private_file_key, 'private mission evidence');

        $parameters = ['membership' => $owner->public_id, 'assignment' => $assignment->public_id, 'asset' => $asset->public_id];
        $signed = URL::temporarySignedRoute('member.mission-assets.download', now()->addMinutes(5), $parameters);
        $this->getJson($signed)->assertUnauthorized();
        $this->actingAs($this->admin())->getJson($signed)->assertForbidden();
        $this->actingAs($peer->user)->getJson($signed)->assertNotFound();
        $this->getJson(URL::temporarySignedRoute('member.mission-assets.download', now()->addMinutes(5),
            array_replace($parameters, ['membership' => $peer->public_id])))->assertNotFound();

        $this->actingAs($owner->user);
        $detail = $this->getJson($this->memberAssignments($owner).'/'.$assignment->public_id)->assertOk();
        $link = $detail->json('data.submissions.0.assets.0.download_url');
        $detail->assertJsonPath('data.submissions.0.assets.0.id', $asset->public_id);
        $this->assertStringNotContainsString($asset->private_file_key, $detail->getContent());
        $this->getJson($link)->assertOk()->assertDownload(basename($asset->private_file_key))
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertStreamedContent('private mission evidence');
        $this->getJson(strtok($link, '?'))->assertForbidden();
        $this->getJson($link.'&extra=1')->assertForbidden();
        $this->getJson(URL::temporarySignedRoute('member.mission-assets.download', now()->addMinutes(5),
            array_replace($parameters, ['assignment' => $otherAssignment->public_id])))->assertNotFound();

        $disk->delete($asset->private_file_key);
        $this->getJson($link)->assertNotFound();
        $this->travel(6)->minutes();
        $this->getJson($link)->assertForbidden();
    }

    public function test_admin_mission_download_checks_signature_assignment_and_missing_file(): void
    {
        $disk = Storage::fake('local');
        $owner = $this->member();
        $assignment = $this->assignment($owner, status: 'submitted');
        $otherAssignment = $this->assignment($owner, status: 'submitted');
        $asset = $this->asset($this->submission($assignment));
        $disk->put($asset->private_file_key, 'evidence');
        $parameters = ['assignment' => $assignment->public_id, 'asset' => $asset->public_id];
        $signed = URL::temporarySignedRoute('admin.mission-assets.download', now()->addMinutes(5), $parameters);

        $this->getJson($signed)->assertUnauthorized();
        $this->actingAs($this->admin())->getJson($signed.'&extra=1')->assertForbidden();
        $this->getJson(URL::temporarySignedRoute('admin.mission-assets.download', now()->addMinutes(5),
            array_replace($parameters, ['assignment' => $otherAssignment->public_id])))->assertNotFound();
        $disk->delete($asset->private_file_key);
        $this->getJson($signed)->assertNotFound();
        $this->travel(6)->minutes();
        $this->getJson($signed)->assertForbidden();
    }

    public function test_member_mission_list_and_detail_scope_and_redact_assignment_data(): void
    {
        $owner = $this->member();
        $peer = $this->member($owner->program);
        $this->consent($owner, 'program_terms');
        $late = $this->assignment($owner, due: '2026-11-26 00:00:00');
        $next = $this->assignment($owner, status: 'submitted');
        $foreign = $this->assignment($peer);
        $asset = $this->asset($this->submission($next));

        $base = $this->memberAssignments($owner);
        $this->getJson($base)->assertUnauthorized();
        $this->actingAs($this->admin())->getJson($base)->assertForbidden();
        $this->actingAs($owner->user)->getJson($base)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $next->public_id)->assertJsonPath('data.0.overdue', false)
            ->assertJsonPath('data.0.status', 'submitted')->assertJsonPath('counts.overdue', 1)
            ->assertJsonPath('counts.submitted', 1)->assertJsonPath('counts.all', 1);
        $this->getJson("$base?status=overdue")->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $late->public_id)->assertJsonPath('data.0.overdue', true)
            ->assertJsonPath('data.0.status', 'to_do');
        $this->getJson("$base?status=to_do")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$base?status=bogus")->assertUnprocessable();
        // Search narrows by mission title (wildcards are literal) while the status counts stay whole.
        $this->getJson("$base?q=Test")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('counts.overdue', 1);
        $this->getJson("$base?q=no-such-mission")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$base?q=%25")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$base?type=story")->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("$base?type=tiktok")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$base?type=bogus")->assertUnprocessable();
        $this->getJson("$base/{$foreign->public_id}")->assertNotFound();
        $detail = $this->getJson("$base/{$next->public_id}")->assertOk()
            ->assertJsonPath('data.program_member_id', $owner->public_id)
            ->assertJsonPath('data.program_id', $owner->program->public_id)
            ->assertJsonPath('data.mission_id', DB::table('missions')->find($next->mission_id)->public_id);
        $this->assertEqualsCanonicalizing(['id', 'program_member_id', 'mission_id', 'program_id', 'evidence',
            'overdue', 'status', 'assigned_at', 'due_at', 'title', 'brief', 'type', 'point_value', 'submissions',
            'latest_submission', 'submission_history'],
            array_keys($detail->json('data')));
        $this->assertEqualsCanonicalizing(['id', 'version', 'content_url', 'status', 'submitted_at', 'reviews', 'assets'],
            array_keys($detail->json('data.submissions.0')));
        $this->assertEqualsCanonicalizing(['id', 'type', 'download_url'], array_keys($detail->json('data.submissions.0.assets.0')));
        $this->assertStringNotContainsString($asset->private_file_key, $detail->getContent());
        $this->postJson("$base/{$foreign->public_id}/submissions")->assertNotFound();
        $this->assertDatabaseCount('mission_submissions', 1);
    }

    #[DataProvider('evidenceModes')]
    public function test_submission_enforces_each_mission_evidence_mode(string $mode, bool $link, bool $screenshot, array $required): void
    {
        $disk = Storage::fake('local');
        $owner = $this->member();
        $this->consent($owner, 'program_terms');
        $assignment = $this->assignment($owner, $this->mission($owner->program, ['mode' => $mode]));
        $route = $this->memberAssignments($owner)."/{$assignment->public_id}/submissions";
        $this->actingAs($owner->user);

        if ($required !== []) {
            $this->postJson($route, [])->assertUnprocessable()->assertJsonValidationErrors($required);
            $this->assertDatabaseCount('mission_submissions', 0);
        }

        $payload = $link ? ['content_url' => 'https://example.test/story'] : [];
        if ($screenshot) {
            $payload['screenshot'] = $this->png();
        }
        $response = $this->postJson($route, $payload)->assertCreated()
            ->assertJsonPath('data.status', 'submitted')->assertJsonPath('data.version', 1);
        $this->assertDatabaseHas('mission_submissions', [
            'public_id' => $response->json('data.id'), 'mission_assignment_id' => $assignment->id,
            'content_url' => $payload['content_url'] ?? null,
        ]);
        $this->assertDatabaseCount('submission_assets', (int) $screenshot);
        $this->assertCount((int) $screenshot, $disk->allFiles());
    }

    public static function evidenceModes(): array
    {
        return [
            'link' => ['link', true, false, ['content_url']],
            'screenshot' => ['screenshot', false, true, ['screenshot']],
            'both' => ['both', true, true, ['content_url', 'screenshot']],
            'either with link' => ['either', true, false, ['content_url']],
            'either with screenshot' => ['either', false, true, ['content_url']],
            'none' => ['none', false, false, []],
        ];
    }

    public function test_submission_rejects_overdue_even_when_legacy_late_flags_allow_it_and_preserves_versions(): void
    {
        $owner = $this->member();
        $this->consent($owner, 'program_terms');
        $date = '2026-11-26 00:00:00';
        $blockedInitial = $this->assignment($owner, $this->mission($owner->program, ['late_submission_allowed' => true]), due: $date);
        $blockedRevision = $this->assignment($owner, $this->mission($owner->program, ['late_revision_allowed' => true]), 'revision', $date);
        $initial = $this->assignment($owner, $this->mission($owner->program));
        $revision = $this->assignment($owner, $this->mission($owner->program), 'revision');
        $prior = $this->submission($revision, status: 'revision');
        $base = $this->memberAssignments($owner);

        $this->postJson("$base/{$initial->public_id}/submissions")->assertUnauthorized();
        $this->actingAs($this->admin())->postJson("$base/{$initial->public_id}/submissions")->assertForbidden();
        $this->actingAs($owner->user);
        $this->postJson("$base/{$blockedInitial->public_id}/submissions")->assertConflict();
        $this->postJson("$base/{$blockedRevision->public_id}/submissions")->assertConflict();
        $this->postJson("$base/{$initial->public_id}/submissions")->assertCreated()->assertJsonPath('data.version', 1);
        $this->postJson("$base/{$revision->public_id}/submissions")->assertCreated()->assertJsonPath('data.version', 2);
        $this->assertDatabaseHas('mission_submissions', ['id' => $prior->id, 'status' => 'revision']);
        $this->assertDatabaseCount('mission_submissions', 3);
    }

    public function test_submission_rejects_bad_uploads_and_applies_its_upload_rate_limit(): void
    {
        $disk = Storage::fake('local');
        $owner = $this->member();
        $this->consent($owner, 'program_terms');
        $assignment = $this->assignment($owner, $this->mission($owner->program, ['mode' => 'screenshot']));
        $route = $this->memberAssignments($owner)."/{$assignment->public_id}/submissions";
        $this->actingAs($owner->user);
        $png = $this->png();
        $oversized = UploadedFile::fake()->createWithContent('oversized.png', $png->getContent().str_repeat(' ', 33 * 1024));
        $this->postJson($route, ['screenshot' => $oversized])
            ->assertUnprocessable()->assertJsonValidationErrors('screenshot');
        for ($attempt = 2; $attempt <= 15; $attempt++) {
            $fixture = UploadedFile::fake()->createWithContent('fake.png', 'not an image');
            $file = new UploadedFile($fixture->getPathname(), 'fake.png', 'image/png', UPLOAD_ERR_OK, true);
            $this->postJson($route, ['screenshot' => $file])->assertUnprocessable()->assertJsonValidationErrors('screenshot');
        }
        $this->postJson($route, ['screenshot' => $this->png()])->assertTooManyRequests()->assertHeader('Retry-After');
        $this->assertDatabaseHas('mission_assignments', ['id' => $assignment->id, 'status' => 'to_do']);
        $this->assertDatabaseCount('mission_submissions', 0);
        $this->assertSame([], $disk->allFiles());
    }

    public function test_submission_stores_three_optimized_private_webps_without_originals(): void
    {
        $disk = Storage::fake('local');
        $owner = $this->member();
        $this->consent($owner, 'program_terms');
        config(['hai.uploads.submission.max_kb' => 5120, 'hai.uploads.submission.mime_types' => 'image/jpeg,image/png,image/webp']);
        $assignment = $this->assignment($owner, $this->mission($owner->program, ['mode' => 'screenshot']));
        $webp = imagecreatetruecolor(80, 40);
        ob_start();
        imagewebp($webp, null, 85);
        $webpBytes = ob_get_clean();
        unset($webp);
        $files = [UploadedFile::fake()->image('wide.jpg', 2400, 1200), UploadedFile::fake()->image('small.png', 64, 32),
            UploadedFile::fake()->createWithContent('image.webp', $webpBytes)];
        $route = $this->memberAssignments($owner).'/'.$assignment->public_id.'/submissions';
        $this->actingAs($owner->user)->postJson($route, ['screenshot' => $files])->assertCreated();
        $assets = DB::table('submission_assets')->orderBy('id')->get();
        $this->assertCount(3, $assets);
        $this->assertCount(3, $disk->allFiles());
        foreach ($assets as $index => $asset) {
            $this->assertStringEndsWith('.webp', $asset->private_file_key);
            $this->assertSame('image/webp', $asset->mime_type);
            $bytes = $disk->get($asset->private_file_key);
            $info = getimagesizefromstring($bytes);
            $this->assertSame([[1920, 960], [64, 32], [80, 40]][$index], [$info[0], $info[1]]);
            $this->assertSame('image/webp', $info['mime']);
            $this->assertSame(strlen($bytes), (int) $asset->size_bytes);
        }
        $this->postJson($route, ['screenshot' => $files])->assertConflict();
        $this->assertDatabaseCount('mission_submissions', 1);
        $this->assertCount(3, $disk->allFiles());
    }

    public function test_screenshot_limits_and_rollback_preserve_historical_evidence(): void
    {
        $disk = Storage::fake('local');
        $owner = $this->member();
        $this->consent($owner, 'program_terms');
        config(['hai.uploads.submission.max_kb' => 5120, 'hai.uploads.submission.mime_types' => 'image/jpeg,image/png,image/webp']);
        $historical = $this->asset($this->submission($this->assignment($owner, status: 'approved')));
        $disk->put($historical->private_file_key, 'Historical evidence');
        $assignment = $this->assignment($owner, $this->mission($owner->program, ['mode' => 'screenshot']));
        $route = $this->memberAssignments($owner).'/'.$assignment->public_id.'/submissions';
        $this->actingAs($owner->user);
        $files = array_map(fn () => UploadedFile::fake()->image('proof.png', 32, 16), range(1, 4));
        $this->postJson($route, ['screenshot' => $files])->assertUnprocessable()->assertJsonValidationErrors('screenshot');
        $this->postJson($route, ['screenshot' => [UploadedFile::fake()->image('wide.png', 8193, 1)]])
            ->assertUnprocessable()->assertJsonValidationErrors('screenshot.0');
        $oversized = UploadedFile::fake()->createWithContent('large.png', $files[0]->getContent().str_repeat(' ', 5 * 1024 * 1024));
        $this->postJson($route, ['screenshot' => [$oversized]])->assertUnprocessable()->assertJsonValidationErrors('screenshot.0');
        $forged = UploadedFile::fake()->createWithContent('fake.jpg', '<html>not an image</html>');
        $this->postJson($route, ['screenshot' => [$forged]])->assertUnprocessable()->assertJsonValidationErrors('screenshot.0');
        $this->rejectDatabaseInsert('fail_screenshot_audit', 'audit_logs', 'mission_submission.submitted');
        $this->postJson($route, ['screenshot' => array_slice($files, 0, 3)])->assertInternalServerError();
        $this->assertDatabaseCount('mission_submissions', 1);
        $this->assertDatabaseCount('submission_assets', 1);
        $this->assertSame([$historical->private_file_key], $disk->allFiles());
        $this->assertDatabaseHas('mission_assignments', ['id' => $assignment->id, 'status' => 'to_do']);
    }

    public function test_admin_submission_queue_filters_status_across_programs_and_paginates_by_due_date(): void
    {
        $owner = $this->member();
        $other = $this->member();
        $route = '/api/admin/mission-submissions';
        $this->getJson($route)->assertUnauthorized();
        $this->actingAs($owner->user)->getJson($route)->assertForbidden();
        $this->actingAs($this->admin())->getJson($route)->assertOk()->assertJsonPath('data', []);
        $this->assignment($owner, status: 'revision', due: '2026-11-25 00:00:00');
        $this->assignment($owner, status: 'approved', due: '2026-11-25 00:00:00');
        $first = $this->assignment($other, status: 'submitted', due: '2026-11-27 00:00:00');
        $second = $this->assignment($owner, status: 'submitted', due: '2026-11-27 00:00:00');
        $this->submission($first);
        $this->submission($second, status: 'revision');
        $this->submission($second, 2);
        for ($i = 0; $i < 23; $i++) {
            $this->submission($this->assignment($owner, status: 'submitted'));
        }
        $last = $this->assignment($other, status: 'submitted', due: '2026-12-04 00:00:00');
        $this->submission($last);
        $response = $this->getJson($route)->assertOk()->assertJsonCount(20, 'data')->assertJsonPath('per_page', 20)
            ->assertJsonPath('data.0.id', $first->public_id)->assertJsonPath('data.1.id', $second->public_id);
        $this->assertEqualsCanonicalizing(['id', 'member_name', 'title', 'type', 'status', 'due_at', 'submission_version', 'submitted_at'],
            array_keys($response->json('data.0')));
        $response->assertJsonPath('data.1.submission_version', 2);
        $next = $this->getJson("$route?page=2")->assertOk()->assertJsonCount(6, 'data')->assertJsonPath('data.5.id', $last->public_id);
        $this->assertEmpty(array_intersect(array_column($response->json('data'), 'id'), array_column($next->json('data'), 'id')));
        $this->getJson("$route?per_page=50")->assertOk()->assertJsonCount(26, 'data');
        foreach (['per_page=51', 'per_page=0', 'page=0'] as $invalid) {
            $this->getJson("$route?$invalid")->assertUnprocessable();
        }
    }

    public function test_submission_history_is_bounded_and_keeps_latest_evidence_on_later_pages(): void
    {
        $owner = $this->member();
        $this->consent($owner, 'program_terms');
        $assignment = $this->assignment($owner, status: 'submitted');
        for ($version = 1; $version <= 21; $version++) {
            $latest = $this->submission($assignment, $version, $version === 21 ? 'submitted' : 'revision');
        }
        $asset = $this->asset($latest);
        $route = '/api/admin/mission-assignments/'.$assignment->public_id;
        $this->actingAs($this->admin())->getJson($route)->assertOk()->assertJsonCount(20, 'data.submissions')
            ->assertJsonPath('data.submission_history.current_page', 1)
            ->assertJsonPath('data.latest_submission.id', $latest->public_id);
        $response = $this->getJson($route.'?history_page=2')->assertOk()->assertJsonCount(1, 'data.submissions')
            ->assertJsonPath('data.submissions.0.version', 1)
            ->assertJsonPath('data.latest_submission.version', 21)
            ->assertJsonPath('data.latest_submission.assets.0.id', $asset->public_id);
        $this->assertStringNotContainsString($asset->private_file_key, $response->getContent());
        $this->getJson($route.'?per_page=51')->assertUnprocessable();
        $this->getJson($route.'?history_page=0')->assertUnprocessable();
        $memberRoute = $this->memberAssignments($owner);
        $this->actingAs($owner->user)->getJson($memberRoute.'/'.$assignment->public_id.'?history_page=2')
            ->assertOk()->assertJsonCount(1, 'data.submissions')->assertJsonPath('data.latest_submission.version', 21);
        $this->getJson($memberRoute.'?per_page=51')->assertUnprocessable();
        $this->getJson($memberRoute)->assertOk()->assertJsonPath('per_page', 15);
    }

    public function test_admin_assignment_preview_preserves_ordered_versions_and_rejects_inconsistent_program(): void
    {
        $owner = $this->member();
        $assignment = $this->assignment($owner, status: 'submitted');
        $mismatched = $this->assignment($owner, $this->mission($this->program()));
        $older = $this->submission($assignment, status: 'revision');
        $newer = $this->submission($assignment, 2);
        $asset = $this->asset($older);
        $admin = $this->admin();
        $this->insert('submission_reviews', ['submission_id' => $older->id, 'reviewer_id' => $admin->id,
            'decision' => 'revision', 'comment' => 'Replace screenshot', 'reviewed_at' => now()]);
        $base = '/api/admin/mission-assignments';
        $url = "$base/{$assignment->public_id}";
        $this->getJson($url)->assertUnauthorized();
        $this->actingAs($owner->user)->getJson($url)->assertForbidden();
        $response = $this->actingAs($admin)->getJson($url)->assertOk()
            ->assertJsonCount(2, 'data.submissions')
            ->assertJsonPath('data.submissions.0.id', $newer->public_id)
            ->assertJsonPath('data.submissions.0.reviews', [])
            ->assertJsonPath('data.submissions.1.id', $older->public_id)
            ->assertJsonPath('data.submissions.1.reviews.0.comment', 'Replace screenshot')
            ->assertJsonPath('data.submissions.1.assets.0.id', $asset->public_id);
        $this->assertStringNotContainsString($asset->private_file_key, $response->getContent());
        $this->getJson("$base/{$mismatched->public_id}")->assertNotFound();
    }

    public function test_mission_review_rejects_foreign_submissions_and_applies_point_delegation(): void
    {
        $owner = $this->member();
        $free = $this->assignment($owner, status: 'submitted');
        $paid = $this->assignment($owner, $this->mission($owner->program, attributes: ['point_value' => 10]), 'submitted');
        $freeVersion = $this->submission($free);
        $paidVersion = $this->submission($paid);
        $base = '/api/admin/mission-assignments';
        $payload = ['decision' => 'approved', 'comment' => 'Checked'];
        $freeUrl = "$base/{$free->public_id}/submissions/{$freeVersion->public_id}/review";
        config(['hai.operational_mission_points_enabled' => false]);

        $this->postJson($freeUrl, $payload)->assertUnauthorized();
        $this->actingAs($this->admin())->postJson("$base/{$free->public_id}/submissions/{$paidVersion->public_id}/review", $payload)->assertNotFound();
        $this->postJson("$base/{$paid->public_id}/submissions/{$paidVersion->public_id}/review", $payload)->assertServiceUnavailable();
        $this->assertDatabaseCount('submission_reviews', 0);
        $this->assertDatabaseHas('mission_submissions', ['id' => $paidVersion->id, 'status' => 'submitted']);
        $this->postJson($freeUrl, $payload)->assertNoContent();
        $this->assertDatabaseHas('mission_submissions', ['id' => $freeVersion->id, 'status' => 'approved']);
        $this->assertDatabaseCount('point_transactions', 0);
    }

    public function test_review_queue_exposes_member_name_and_rejection_is_final_without_points(): void
    {
        config(['hai_phase2.notifications_enabled' => true]);
        $owner = $this->member();
        $assignment = $this->assignment($owner, $this->mission($owner->program, attributes: ['point_value' => 100]), 'submitted');
        $older = $this->submission($assignment, status: 'revision');
        $current = $this->submission($assignment, 2);
        $review = "/api/admin/mission-assignments/{$assignment->public_id}/submissions/{$current->public_id}/review";
        $queue = '/api/admin/mission-submissions';
        $this->actingAs($this->admin())->getJson("$queue?status=submitted&type=instagram_story")->assertOk()
            ->assertJsonPath('data.0.member_name', $owner->user->name)->assertJsonPath('data.0.submission_version', 2);
        $this->postJson($review, ['decision' => 'rejected', 'comment' => ''])->assertUnprocessable();
        $payload = ['decision' => 'rejected', 'comment' => 'Evidence does not meet the mission requirements.'];
        $this->postJson($review, $payload)->assertNoContent();
        $this->postJson($review, $payload)->assertConflict();
        $this->getJson("$queue?status=submitted")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$queue?status=approved")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$queue?status=rejected&type=instagram_story")->assertOk()
            ->assertJsonPath('data.0.id', $assignment->public_id)->assertJsonPath('data.0.member_name', $owner->user->name);
        $this->getJson("$queue?status=rejected&type=tiktok")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/admin/mission-assignments/{$assignment->public_id}")->assertOk()
            ->assertJsonPath('data.member_name', $owner->user->name);
        $this->assertDatabaseHas('mission_assignments', ['id' => $assignment->id, 'status' => 'rejected']);
        $this->assertDatabaseHas('mission_submissions', ['id' => $older->id, 'status' => 'revision']);
        $this->assertDatabaseHas('mission_submissions', ['id' => $current->id, 'status' => 'rejected']);
        $this->assertDatabaseCount('point_transactions', 0);
        $this->assertDatabaseCount('submission_reviews', 1);
        $this->assertDatabaseCount('notifications', 1);
        $this->assertDatabaseHas('notifications', ['program_member_id' => $owner->id,
            'event_key' => 'mission:'.$current->public_id.':rejected']);
        $this->assertEquals(['resource_id' => $assignment->public_id, 'status' => 'rejected'],
            json_decode(DB::table('notifications')->sole()->payload_json, true, flags: JSON_THROW_ON_ERROR));
    }

    public function test_mission_approval_rolls_back_credit_review_and_status_when_audit_fails(): void
    {
        config(['hai.operational_mission_points_enabled' => true, 'hai.mission_ranking_eligible' => true]);
        $owner = $this->member();
        $mission = $this->mission($owner->program, attributes: ['point_value' => 10]);
        $assignment = $this->assignment($owner, $mission, 'submitted');
        $submission = $this->submission($assignment);
        $this->rejectDatabaseInsert('fail_mission_audit', 'audit_logs', 'mission_submission.approved');

        $route = "/api/admin/mission-assignments/{$assignment->public_id}/submissions/{$submission->public_id}/review";
        $this->actingAs($this->admin())->postJson($route, ['decision' => 'approved', 'comment' => 'Checked'])
            ->assertInternalServerError();
        $this->assertDatabaseHas('mission_assignments', ['id' => $assignment->id, 'status' => 'submitted']);
        $this->assertDatabaseHas('mission_submissions', ['id' => $submission->id, 'status' => 'submitted']);
        $this->assertDatabaseCount('submission_reviews', 0);
        $this->assertDatabaseCount('point_transactions', 0);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_home_calculates_each_cohort_and_keeps_only_owned_pending_mission_reminders(): void
    {
        $member = $this->member();
        $cohort = $this->member(attributes: ['start_date' => '2026-11-20'], user: $member->user);
        $peer = $this->member($member->program);
        $this->consent($member, 'program_terms');
        $pending = $this->assignment($member, due: '2026-11-28 12:00:00');
        $this->assignment($member, due: '2026-11-27 12:00:00'); // overdue: hidden from the reminders
        $revision = $this->assignment($member, status: 'revision');
        $this->assignment($member, status: 'submitted');
        $this->assignment($member, status: 'approved');
        $this->assignment($peer);
        $this->assignment($member, $this->mission($cohort->program));
        foreach (['2026-10-30', '2026-11-25', '2026-11-26', '2026-11-28', '2026-11-29'] as $date) {
            DB::table('daily_checkins')->insert(['program_member_id' => $member->id,
                'checkin_date' => $date, 'checked_in_at' => now(), 'source' => 'member']);
        }
        DB::table('point_transactions')->insert(['program_member_id' => $member->id, 'event_type' => 'daily_checkin',
            'points_delta' => 7, 'idempotency_key' => 'home-fixture-credit', 'created_at' => now()]);
        $this->actingAs($member->user)->getJson("/api/member/programs/{$member->public_id}/home")->assertOk()
            ->assertExactJson(['data' => [
                'id' => $member->public_id, 'status' => 'active', 'timezone' => 'Asia/Jakarta',
                'today' => '2026-11-28', 'start_date' => '2026-11-01', 'end_date' => '2027-01-29',
                'day' => 28, 'streak' => 1, 'checkin_dates' => ['2026-11-28', '2026-11-26', '2026-11-25'],
                'checkin_progress' => ['completed' => 3, 'total' => 90, 'percentage' => 3.3],
                'wallet_balance' => 7, 'mission_reminders' => [
                    ['id' => $pending->public_id, 'title' => 'Test mission', 'status' => 'to_do', 'due_at' => $pending->due_at],
                    ['id' => $revision->public_id, 'title' => 'Test mission', 'status' => 'revision', 'due_at' => $revision->due_at],
                ],
            ]]);
        $this->getJson("/api/member/programs/{$cohort->public_id}/home")->assertOk()
            ->assertJsonPath('data.day', 9)->assertJsonPath('data.streak', 0)->assertJsonPath('data.mission_reminders', []);
    }

    public function test_admin_mission_index_validates_program_filter_and_paginates_only_the_selected_program(): void
    {
        $owner = $this->member();
        $other = $this->member();
        $route = '/api/admin/missions';
        $this->getJson($route)->assertUnauthorized();
        $this->actingAs($owner->user)->getJson($route)->assertForbidden();
        $this->actingAs($this->admin());
        $this->getJson("$route?program_id={$owner->program_id}")->assertUnprocessable()->assertJsonValidationErrors('program_id');
        $this->getJson("$route?program_id=".Str::uuid())->assertUnprocessable()->assertJsonValidationErrors('program_id');

        $first = $this->mission($owner->program, attributes: ['title' => 'First']);
        for ($i = 0; $i < 24; $i++) {
            $this->mission($owner->program);
        }
        $last = $this->mission($owner->program, attributes: ['title' => 'Last']);
        $foreign = $this->mission($other->program);
        $filtered = "$route?program_id={$owner->program->public_id}";
        $this->getJson($route)->assertOk()->assertJsonPath('data.0.id', $foreign->public_id);
        $this->getJson($filtered)->assertOk()->assertJsonCount(15, 'data')
            ->assertJsonPath('data.0.id', $last->public_id)->assertJsonMissing(['id' => $foreign->public_id])
            ->assertJsonPath('counts.published', 26);
        $this->getJson("$filtered&page=2")->assertOk()->assertJsonCount(11, 'data')
            ->assertJsonPath('data.10.id', $first->public_id);
        $this->getJson("$filtered&q=Last")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $last->public_id);
        $this->getJson("$filtered&status=overdue")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$filtered&status=bogus")->assertUnprocessable();
    }

    public function test_mission_authoring_checks_roles_input_and_delegation_and_preserves_assigned_program(): void
    {
        config(['hai.operational_mission_points_enabled' => false]);
        $member = $this->member($this->program(['status' => 'active']));
        $other = $this->program();
        $route = '/api/admin/missions';
        $payload = [
            'program_id' => $member->program->public_id, 'title' => 'Brief title', 'type' => 'story',
            'brief' => 'Original brief', 'status' => 'draft', 'point_value' => 50,
            'publish_at' => '2026-11-27T18:00:00+00:00',
            'assignment_end_at' => '2026-12-02T19:00:00+07:00', 'mission_duration_days' => 1,
            'evidence' => ['mode' => 'link', 'late_submission_allowed' => false, 'late_revision_allowed' => true],
        ];
        $this->postJson($route, $payload)->assertUnauthorized();
        $this->actingAs($member->user)->postJson($route, $payload)->assertForbidden();
        $admin = $this->admin();
        $this->actingAs($admin)->postJson($route, ['status' => str_repeat('x', 33), 'type' => ['story']])
            ->assertUnprocessable()->assertJsonValidationErrors('program_id');
        $invalid = array_replace($payload, [
            'title' => '', 'brief' => ['wrong'], 'type' => ['story'], 'status' => str_repeat('x', 33),
            'point_value' => -1, 'publish_at' => '2026-12-03',
            'evidence' => ['mode' => 'invalid', 'late_submission_allowed' => 'maybe'],
        ]);
        $this->postJson($route, $invalid)->assertUnprocessable()->assertJsonValidationErrors([
            'title', 'type', 'brief', 'status', 'point_value', 'publish_at', 'evidence.mode',
            'evidence.late_submission_allowed', 'evidence.late_revision_allowed',
        ]);
        $this->postJson($route, array_replace($payload, ['point_value' => 5]))->assertUnprocessable();
        $this->assertDatabaseCount('missions', 0);
        $created = $this->postJson($route, $payload)->assertCreated()
            ->assertJsonPath('data.status', 'draft')->assertJsonPath('data.deadline_at', '2026-12-03 12:00:00')
            ->assertJsonPath('data.type', 'story')->json('data.id');
        $this->assertDatabaseCount('mission_assignments', 0);
        $target = "$route/$created";
        $edited = array_replace($payload, ['program_id' => $other->public_id, 'status' => 'published', 'brief' => 'New brief']);

        $this->actingAs($member->user)->putJson($target, $edited)->assertForbidden();
        $this->actingAs($admin)->putJson("$route/".Str::uuid(), $edited)->assertNotFound();
        $this->putJson($target, ['title' => 'x'])->assertUnprocessable()->assertJsonValidationErrors(['type', 'publish_at']);
        $this->putJson($target, array_replace($edited, ['point_value' => 5]))->assertUnprocessable();

        $mission = DB::table('missions')->where('public_id', $created)->first();
        $this->putJson($target, $edited)->assertOk()->assertJsonPath('data.id', $created)
            ->assertJsonPath('data.program_id', $member->program->public_id)->assertJsonPath('data.brief', 'New brief')
            ->assertJsonPath('data.status', 'published')->assertJsonCount(5, 'data.evidence')
            ->assertJsonPath('data.evidence.point_policy', 'current_rule')
            ->assertJsonPath('data.evidence.mode', 'link')
            ->assertJsonPath('data.evidence.late_submission_allowed', false)
            ->assertJsonPath('data.evidence.late_revision_allowed', true)
            ->assertJsonPath('data.recipient_count', 1);
        $this->assertDatabaseHas('missions', ['id' => $mission->id, 'program_id' => $member->program_id,
            'brief' => 'New brief', 'status' => 'published', 'point_value' => 50]);
        $this->assertDatabaseHas('mission_assignments', ['mission_id' => $mission->id,
            'program_member_id' => $member->id, 'status' => 'to_do', 'due_at' => '2026-11-28 18:00:00']);
    }

    public function test_admin_deletes_mission_by_archiving_and_preserves_submission_and_point_history(): void
    {
        $member = $this->member();
        $this->consent($member, 'program_terms');
        $mission = $this->mission($member->program);
        $pending = $this->assignment($member, $mission);
        $done = $this->assignment($member, $this->mission($member->program), 'submitted');
        $submission = $this->submission($done);
        $archivedWithHistory = $done->mission_id;
        $route = '/api/admin/missions/'.$mission->public_id;

        $this->deleteJson($route)->assertUnauthorized();
        $this->actingAs($member->user)->deleteJson($route)->assertForbidden();
        $this->actingAs($this->admin());
        $this->deleteJson($route)->assertNoContent();
        $this->deleteJson($route)->assertNoContent();
        $this->deleteJson('/api/admin/missions/'.Str::uuid())->assertNotFound();
        $this->deleteJson('/api/admin/missions/'.DB::table('missions')->where('id', $archivedWithHistory)->value('public_id'))->assertNoContent();

        $this->assertDatabaseHas('missions', ['id' => $mission->id, 'status' => 'archived']);
        $this->assertDatabaseHas('mission_assignments', ['id' => $pending->id]);
        $this->assertDatabaseHas('mission_submissions', ['id' => $submission->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'mission.archived', 'entity_id' => $mission->id]);
        $this->getJson('/api/admin/missions?program_id='.$member->program->public_id)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/mission-assignments/'.$done->public_id)->assertOk()->assertJsonPath('data.latest_submission.id', $submission->public_id);
        $this->actingAs($member->user);
        $base = $this->memberAssignments($member);
        $this->getJson($base)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $done->public_id);
        $this->postJson("$base/{$pending->public_id}/submissions")->assertConflict();
    }

    public function test_admin_mission_overdue_tab_separates_published_missions_past_their_deadline(): void
    {
        $member = $this->member();
        $live = $this->mission($member->program, attributes: ['title' => 'Live', 'deadline_at' => now()->addDay()]);
        $expired = $this->mission($member->program, attributes: ['title' => 'Expired', 'deadline_at' => now()->subDay()]);
        $draft = $this->mission($member->program, attributes: ['title' => 'Draft', 'status' => 'draft', 'deadline_at' => now()->subDay()]);
        $route = '/api/admin/missions?program_id='.$member->program->public_id;
        $this->actingAs($this->admin());

        $this->getJson($route)->assertOk()->assertJsonCount(2, 'data')->assertJsonMissing(['id' => $expired->public_id])
            ->assertJsonPath('counts', ['draft' => 1, 'published' => 1, 'paused' => 0, 'overdue' => 1]);
        $this->getJson("$route&status=overdue")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $expired->public_id);
        $this->getJson("$route&status=published")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $live->public_id);
        $this->getJson("$route&mission={$expired->public_id}")->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_admin_can_deactivate_and_reactivate_a_published_mission_without_losing_history(): void
    {
        $member = $this->member($this->program(['status' => 'active']));
        $this->consent($member, 'program_terms');
        $mission = $this->mission($member->program, attributes: ['deadline_at' => now()->addWeek()]);
        $assignment = $this->assignment($member, $mission, due: now()->addDay()->toDateTimeString());
        $this->actingAs($this->admin());

        $this->postJson("/api/admin/missions/{$mission->public_id}/activation", ['action' => 'resume'])->assertConflict();
        $this->postJson("/api/admin/missions/{$mission->public_id}/activation", ['action' => 'pause'])->assertNoContent();
        $this->assertDatabaseHas('missions', ['id' => $mission->id, 'status' => 'paused']);
        $this->assertDatabaseHas('mission_assignments', ['id' => $assignment->id, 'status' => 'to_do']);

        $this->actingAs($member->user);
        $this->postJson($this->memberAssignments($member)."/{$assignment->public_id}/submissions")->assertConflict();

        $this->actingAs($this->admin());
        $this->postJson("/api/admin/missions/{$mission->public_id}/activation", ['action' => 'pause'])->assertConflict();
        $this->postJson("/api/admin/missions/{$mission->public_id}/activation", ['action' => 'resume'])->assertNoContent();
        $this->assertDatabaseHas('missions', ['id' => $mission->id, 'status' => 'published']);

        $this->actingAs($member->user);
        $this->postJson($this->memberAssignments($member)."/{$assignment->public_id}/submissions")->assertCreated();
    }

    public function test_admin_toggles_kol_account_status_and_inactive_accounts_cannot_authenticate(): void
    {
        $member = $this->member();
        $other = $this->member($member->program);
        $email = $member->user->email;
        $admin = $this->admin();
        $route = '/api/admin/kol-accounts/'.$member->user->public_id.'/status';

        $this->patchJson($route, ['status' => 'inactive'])->assertUnauthorized();
        $this->actingAs($member->user)->patchJson($route, ['status' => 'inactive'])->assertForbidden();
        $this->actingAs($admin)->patchJson($route, ['status' => 'banned'])->assertUnprocessable();
        $this->patchJson('/api/admin/kol-accounts/'.$admin->public_id.'/status', ['status' => 'inactive'])->assertNotFound();
        $this->patchJson($route, ['status' => 'inactive'])->assertOk()->assertJsonPath('data.account_status', 'inactive');
        $this->patchJson($route, ['status' => 'inactive'])->assertOk();

        $this->assertDatabaseHas('users', ['id' => $member->user_id, 'status' => 'inactive']);
        $this->assertNotNull($member->user->fresh()->deactivated_at);
        $this->assertDatabaseHas('program_members', ['id' => $member->id, 'status' => 'active']);
        $this->assertFalse($member->user->fresh()->canAccessHai());
        $list = '/api/admin/program-members';
        $this->getJson($list)->assertOk()->assertJsonCount(2, 'data');
        $this->getJson("$list?account=active")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $other->public_id)
            ->assertJsonPath('data.0.account_status', 'active');
        $this->getJson("$list?account=inactive")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $member->public_id)
            ->assertJsonPath('data.0.account_status', 'inactive');
        $this->getJson("$list?q=".urlencode($member->user->name).'&account=inactive')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("$list?account=bogus")->assertUnprocessable();
        $this->postJson('/api/logout');
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/login', ['email' => $email, 'password' => 'password'])->assertUnprocessable();

        $this->actingAs($admin)->patchJson($route, ['status' => 'active'])->assertOk()->assertJsonPath('data.account_status', 'active');
        $this->assertNull($member->user->fresh()->deactivated_at);
        $this->assertSame('active', $member->user->fresh()->status);
        $this->getJson($list)->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_open_ended_mission_without_assignment_window_assigns_by_duration_and_validates_schedule(): void
    {
        $program = $this->program(['status' => 'active']);
        $member = $this->member($program);
        $admin = $this->admin();
        $payload = ['program_id' => $program->public_id, 'title' => 'Open ended', 'type' => 'story', 'brief' => 'Brief',
            'status' => 'published', 'publish_at' => '2026-11-27T18:00:00+00:00', 'mission_duration_days' => 3,
            'evidence' => ['mode' => 'link', 'late_submission_allowed' => false, 'late_revision_allowed' => false]];
        $this->actingAs($admin);

        $this->postJson('/api/admin/missions', array_diff_key($payload, ['mission_duration_days' => 1]))->assertUnprocessable()->assertJsonValidationErrors('mission_duration_days');
        $this->postJson('/api/admin/missions', $payload + ['assignment_end_at' => '2026-11-27T17:00:00+00:00'])->assertUnprocessable()->assertJsonValidationErrors('assignment_end_at');
        $id = $this->postJson('/api/admin/missions', $payload)->assertCreated()->assertJsonPath('data.assignment_end_at', null)
            ->assertJsonPath('data.recipient_count', 1)->assertJsonPath('data.overdue', false)->json('data.id');
        $this->assertDatabaseHas('missions', ['public_id' => $id, 'assignment_end_at' => null, 'deadline_at' => null]);
        $assignment = DB::table('mission_assignments')->where('program_member_id', $member->id)->first();
        $this->assertSame(3, (int) \Carbon\CarbonImmutable::parse($assignment->assigned_at)->diffInDays(\Carbon\CarbonImmutable::parse($assignment->due_at)));

        $late = $this->member($program);
        \App\Support\AutomaticMissionAssignment::forMember($late);
        $this->assertDatabaseCount('mission_assignments', 2);
        $route = '/api/admin/missions?program_id='.$program->public_id;
        $this->getJson($route)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('counts.published', 1)->assertJsonPath('counts.overdue', 0);
        $this->putJson("/api/admin/missions/$id", $payload + ['assignment_end_at' => '2026-12-31T00:00:00+00:00'])->assertOk()
            ->assertJsonPath('data.assignment_end_at', '2026-12-31 00:00:00');
    }

    public function test_mission_overdue_follows_assignment_duration_not_the_assignment_window_date(): void
    {
        $member = $this->member();
        $mission = $this->mission($member->program, attributes: ['title' => 'Duration based',
            'assignment_end_at' => now()->subDay(), 'deadline_at' => now()->addDays(2)]);
        $open = $this->assignment($member, $mission, due: now()->addHours(5)->toDateTimeString());
        $route = '/api/admin/missions?program_id='.$member->program->public_id;
        $this->actingAs($this->admin());

        $this->getJson($route)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.overdue', false);
        $this->getJson("$route&status=overdue")->assertOk()->assertJsonCount(0, 'data');

        DB::table('mission_assignments')->where('id', $open->id)->update(['due_at' => now()->subMinute()]);
        $this->getJson($route)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$route&status=overdue")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.overdue', true)
            ->assertJsonPath('counts.overdue', 1)->assertJsonPath('counts.published', 0);

        DB::table('mission_assignments')->where('id', $open->id)->update(['status' => 'submitted']);
        $late = $this->assignment($this->member($member->program), $mission, due: now()->addHour()->toDateTimeString());
        $this->getJson("$route&status=overdue")->assertOk()->assertJsonCount(0, 'data');
        $this->assertNotNull($late);
    }

    public function test_guests_cannot_edit_missions(): void
    {
        $mission = $this->mission($this->program());

        $this->putJson("/api/admin/missions/{$mission->public_id}")->assertUnauthorized();
    }

    public function test_publish_and_activation_assign_eligible_kols_with_individual_deadlines(): void
    {
        $program = $this->program(['status' => 'active']);
        $member = $this->member($program);
        $approved = $this->member($program, ['status' => 'approved', 'joined_at' => now()]);
        $this->member($program, ['status' => 'invited']);
        $admin = $this->admin();
        $this->member($program, user: $admin);
        $payload = ['program_id' => $program->public_id, 'title' => 'Automatic mission', 'type' => 'story',
            'brief' => 'Mission brief', 'status' => 'published', 'publish_at' => '2026-11-27T18:00:00+00:00',
            'assignment_end_at' => '2026-12-02T19:00:00+07:00', 'mission_duration_days' => 1,
            'evidence' => ['mode' => 'link', 'late_submission_allowed' => false, 'late_revision_allowed' => false]];

        $this->postJson('/api/admin/missions', $payload)->assertUnauthorized();
        $this->actingAs($member->user)->postJson('/api/admin/missions', $payload)->assertForbidden();
        $created = $this->actingAs($admin)->postJson('/api/admin/missions', $payload)->assertCreated()
            ->assertJsonPath('data.recipient_count', 1)->json('data.id');
        $route = "/api/admin/missions/$created/assignments";
        $this->getJson($route)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.program_member_id', $member->public_id)
            ->assertJsonPath('data.0.due_at', '2026-11-28 18:00:00');
        $assignment = DB::table('mission_assignments')->sole();
        $this->assertDatabaseHas('audit_logs', ['actor_id' => $admin->id, 'action' => 'mission_assignment.created',
            'entity_type' => 'mission_assignment', 'entity_id' => $assignment->id]);
        $this->travel(2)->hours();
        $this->patchJson("/api/admin/program-members/{$approved->public_id}/activation", ['reason' => 'Eligible now'])
            ->assertNoContent();
        $this->getJson($route)->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.1.program_member_id', $approved->public_id)
            ->assertJsonPath('data.1.due_at', '2026-11-28 20:00:00');
        $this->putJson("/api/admin/missions/$created", $payload)->assertOk()->assertJsonPath('data.recipient_count', 2);
        $this->assertDatabaseCount('mission_assignments', 2);

        $next = $this->member($program, ['status' => 'approved', 'joined_at' => now()]);
        $this->rejectDatabaseInsert('fail_assignment_audit', 'audit_logs', 'mission_assignment.created');
        $this->patchJson("/api/admin/program-members/{$next->public_id}/activation", ['reason' => 'Eligible now'])
            ->assertInternalServerError();
        $this->assertDatabaseCount('mission_assignments', 2);
        $this->assertDatabaseHas('program_members', ['id' => $next->id, 'status' => 'approved']);
    }

    public function test_content_rules_apply_at_approval_without_repricing_legacy_or_paid_assignments(): void
    {
        $member = $this->member($this->program(['status' => 'active']));
        $this->consent($member, 'program_terms');
        $admin = $this->admin();
        $legacy = $this->assignment($member, $this->mission($member->program,
            ['fixed_approved_points' => 100], ['type' => 'tiktok', 'point_event' => 'instagram_reels_tiktok', 'point_value' => 100]));
        DB::table('mission_assignments')->where('id', $legacy->id)->update(['point_snapshot_json' => json_encode(
            \App\Support\PointRules::snapshot('instagram_reels_tiktok'), JSON_THROW_ON_ERROR)]);
        $this->actingAs($admin);
        $configuration = $this->getJson('/api/admin/point-rules?active=1')->assertOk()
            ->assertJsonMissing(['event_type' => 'instagram_reels_tiktok'])->json('data');
        foreach (['instagram_story' => 50, 'instagram_reels' => 100, 'tiktok' => 100] as $event => $points) {
            $matching = array_values(array_filter($configuration, fn ($rule) => $rule['event_type'] === $event));
            $this->assertCount(1, $matching);
            $this->assertSame($points, $matching[0]['points']);
        }
        $payload = ['program_id' => $member->program->public_id, 'title' => 'Configured TikTok', 'type' => 'tiktok',
            'brief' => 'Publish a content link.', 'status' => 'published', 'publish_at' => now()->toIso8601String(),
            'assignment_end_at' => now()->addDays(2)->toIso8601String(), 'mission_duration_days' => 1,
            'evidence' => ['mode' => 'link', 'late_submission_allowed' => false, 'late_revision_allowed' => false]];
        $mission = $this->postJson('/api/admin/missions', $payload)->assertCreated()
            ->assertJsonPath('data.point_value', 100)->json('data.id');
        $assignment = DB::table('mission_assignments')->where('mission_id',
            DB::table('missions')->where('public_id', $mission)->value('id'))->sole();
        $this->assertNull($assignment->point_snapshot_json);
        $rule = \App\Support\PointRules::snapshot('tiktok');
        $change = ['event_type' => 'tiktok', 'points' => 30, 'ranking_eligible' => $rule['ranking_eligible'],
            'idempotency_key' => 'tiktok-thirty'];
        $this->putJson('/api/admin/point-rules/'.$rule['rule_public_id'], array_replace($change, ['points' => -1]))
            ->assertUnprocessable();
        $this->putJson('/api/admin/point-rules/'.$rule['rule_public_id'], array_replace($change, ['points' => 1.5]))
            ->assertUnprocessable();
        $this->putJson('/api/admin/point-rules/'.$rule['rule_public_id'], array_replace($change, ['event_type' => 'instagram_reels']))
            ->assertConflict();
        $this->postJson('/api/admin/point-rules', array_replace($change, ['event_type' => 'instagram_reels_tiktok']))
            ->assertUnprocessable()->assertJsonValidationErrors('event_type');
        $newRule = $this->putJson('/api/admin/point-rules/'.$rule['rule_public_id'], $change)->assertCreated()->json('data.id');
        $this->assertDatabaseHas('audit_logs', ['entity_type' => 'point_rule',
            'entity_id' => DB::table('point_rules')->where('public_id', $newRule)->value('id'),
            'action' => 'point_rule.versioned', 'reason' => 'Versi aturan poin disimpan oleh Admin.']);
        $this->putJson('/api/admin/point-rules/'.$rule['rule_public_id'], $change)->assertOk();
        $ruleCount = DB::table('point_rules')->count();
        $backfill = require database_path('migrations/2026_12_07_000001_configure_content_point_rules.php');
        $backfill->up();
        $this->assertDatabaseCount('point_rules', $ruleCount);
        $this->assertSame(30, \App\Support\PointRules::snapshot('tiktok')['points']);
        $this->assertSame(100, \App\Support\PointRules::snapshot('instagram_reels')['points']);
        $this->assertSame(50, \App\Support\PointRules::snapshot('instagram_story')['points']);
        $current = $this->getJson('/api/admin/point-rules?active=1')->assertOk()->json('data');
        $this->assertCount(1, array_filter($current, fn ($item) => $item['event_type'] === 'tiktok'));
        $this->deleteJson('/api/admin/point-rules/'.$newRule)->assertConflict();
        $base = $this->memberAssignments($member);
        $this->actingAs($member->user)->getJson($base.'/'.$legacy->public_id)->assertOk()->assertJsonPath('data.point_value', 100);
        $this->getJson($base.'/'.$assignment->public_id)->assertOk()->assertJsonPath('data.point_value', 30);
        $submission = $this->postJson($base.'/'.$assignment->public_id.'/submissions', ['content_url' => 'https://www.tiktok.com/@fixture/video/1'])
            ->assertCreated()->json('data.id');
        $review = '/api/admin/mission-assignments/'.$assignment->public_id.'/submissions/'.$submission.'/review';
        $this->actingAs($admin)->getJson('/api/admin/mission-assignments/'.$assignment->public_id)
            ->assertOk()->assertJsonPath('data.point_value', 30);
        $this->postJson($review, ['decision' => 'approved', 'comment' => 'Valid evidence'])->assertNoContent();
        $this->postJson($review, ['decision' => 'approved', 'comment' => 'Retry'])->assertConflict();
        $credit = DB::table('point_transactions')->where('idempotency_key', 'mission-approved:'.$assignment->id)->sole();
        $this->assertSame(30, (int) $credit->points_delta);
        $this->putJson('/api/admin/point-rules/'.$newRule, array_replace($change, ['points' => 0, 'idempotency_key' => 'tiktok-zero']))
            ->assertCreated();
        $this->actingAs($member->user)->getJson($base.'/'.$assignment->public_id)->assertOk()->assertJsonPath('data.point_value', 30);
        $this->assertDatabaseHas('point_transactions', ['id' => $credit->id, 'points_delta' => 30]);
        $this->assertEquals(json_decode($credit->snapshot_json, true, flags: JSON_THROW_ON_ERROR),
            json_decode(DB::table('point_transactions')->where('id', $credit->id)->value('snapshot_json'), true, flags: JSON_THROW_ON_ERROR));
        $this->assertDatabaseCount('point_transactions', 1);
    }

    private function mission(Program $program, array $evidence = [], array $attributes = []): object
    {
        return $this->insert('missions', $attributes + [
            'program_id' => $program->id,
            'title' => 'Test mission',
            'type' => 'story',
            'brief' => 'Test brief',
            'status' => 'published',
            'point_value' => 0,
            'deadline_at' => '2026-12-03 12:00:00',
            'evidence_requirements_json' => json_encode($evidence + [
                'mode' => 'none', 'late_submission_allowed' => false, 'late_revision_allowed' => false,
            ], JSON_THROW_ON_ERROR),
        ]);
    }

    private function assignment(ProgramMember $member, ?object $mission = null, string $status = 'to_do', string $due = '2026-12-03 12:00:00'): object
    {
        return $this->insert('mission_assignments', [
            'mission_id' => ($mission ?? $this->mission($member->program))->id,
            'program_member_id' => $member->id,
            'status' => $status,
            'assigned_at' => now(),
            'due_at' => $due,
        ]);
    }

    private function submission(object $assignment, int $version = 1, string $status = 'submitted'): object
    {
        return $this->insert('mission_submissions', [
            'mission_assignment_id' => $assignment->id, 'version' => $version,
            'status' => $status, 'submitted_at' => now(),
        ]);
    }

    private function asset(object $submission): object
    {
        return $this->insert('submission_assets', [
            'submission_id' => $submission->id, 'asset_type' => 'screenshot',
            'private_file_key' => 'mission-evidence/'.Str::uuid().'.png', 'mime_type' => 'image/png', 'size_bytes' => 8,
        ]);
    }

    private function memberAssignments(ProgramMember $member): string
    {
        return "/api/member/programs/{$member->public_id}/mission-assignments";
    }
}
