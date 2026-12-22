<?php

namespace Database\Seeders;

use App\Models\User;
use App\Support\PointRules;
use App\Support\SelfRegistration;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

class PhaseOneDemoSeeder extends Seeder
{
    public function run(): void
    {
        $database = str_replace('\\', '/', DB::connection()->getDatabaseName());
        $root = str_replace('\\', '/', base_path());
        $password = config('hai.demo_password');
        $isolatedFile = preg_match('~^'.preg_quote($root, '~').'/storage/app/testing/registration-e2e/[a-f0-9]{32}/database\.sqlite$~D', $database)
            && trim((string) @file_get_contents(dirname($database).'/isolation.marker')) === basename(dirname($database));
        if (! app()->environment('testing') || DB::getDriverName() !== 'sqlite' || ($database !== ':memory:' && ! $isolatedFile)
            || ! is_string($password) || strlen($password) < 12 || strlen($password) > 72
            || ! preg_match('/[A-Z]/', $password) || ! preg_match('/[a-z]/', $password) || ! preg_match('/[0-9]/', $password)
            || User::query()->where('role', User::MEMBER)->exists() || DB::table('missions')->exists()) {
            throw new RuntimeException('Demo seed requires an empty, verified disposable SQLite database and a dedicated password.');
        }
        $cohort = SelfRegistration::cohort();
        if (! $cohort) {
            throw new RuntimeException('Demo seed requires a configured active cohort.');
        }
        DB::transaction(function () use ($password, $cohort): void {
            $user = User::factory()->create(['name' => 'DEMO Lokal KOL', 'email' => 'demo-kol@example.test', 'password' => $password,
                'role' => User::MEMBER, 'status' => 'active', 'display_name' => 'DEMO Lokal', 'phone' => '+628000000001', 'phone_e164' => '+628000000001']);
            foreach (['program_terms', 'progress_data', 'leaderboard_display'] as $type) {
                DB::table('user_consents')->insert(['user_id' => $user->id, 'consent_type' => $type,
                    'policy_version' => config('hai.policies.'.$type.'.version'), 'accepted_at' => now()]);
            }
            DB::table('kol_registrations')->insert(['user_id' => $user->id, 'initial_weight_kg' => '65.25',
                'initial_height_cm' => '168.50', 'created_at' => now()]);
            SelfRegistration::enroll($user);
            $member = $user->programMemberships()->sole();
            $day = $cohort->start_date;
            DB::table('daily_checkins')->insert(['program_member_id' => $member->id, 'checkin_date' => $day, 'checked_in_at' => now(), 'source' => 'member']);
            // One entry per member per day (unique program_member_id + measured_on), so seed two consecutive days.
            foreach (['64.90', '64.75'] as $offset => $weight) {
                DB::table('weight_entries')->insert(['program_member_id' => $member->id,
                    'measured_on' => CarbonImmutable::parse($day)->addDays($offset)->toDateString(), 'weight_kg' => $weight, 'created_at' => now()]);
            }
            DB::table('activity_logs')->insert(['program_member_id' => $member->id, 'activity_type' => 'walking', 'activity_date' => $day,
                'duration_minutes' => 30, 'notes' => 'Data sintetis demonstrasi lokal.', 'created_at' => now(), 'updated_at' => now()]);
            $key = 'demo/progress.png';
            $bytes = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jV1sAAAAASUVORK5CYII=');
            Storage::disk('local')->put($key, $bytes);
            DB::table('progress_photos')->insert(['program_member_id' => $member->id, 'captured_on' => $day, 'angle' => 'front',
                'private_file_key' => $key, 'uploaded_at' => now()]);
            foreach (['to_do' => 'healthy_habit_challenge', 'submitted' => 'instagram_story', 'approved' => 'weekly_reflection', 'revision' => 'instagram_reels_tiktok'] as $status => $event) {
                $deadline = now()->addDays(7);
                $snapshot = PointRules::snapshot($event);
                $mission = DB::table('missions')->insertGetId(['program_id' => $member->program_id, 'title' => 'DEMO Refleksi '.$status,
                    'type' => $event, 'point_event' => $event, 'brief' => 'Misi sintetis khusus demonstrasi lokal.',
                    'deadline_at' => $deadline, 'point_value' => $snapshot['points'], 'status' => 'published',
                    'evidence_requirements_json' => json_encode(['mode' => 'link', 'late_submission_allowed' => false, 'late_revision_allowed' => true]),
                    'created_at' => now(), 'updated_at' => now()]);
                $assignment = DB::table('mission_assignments')->insertGetId(['program_member_id' => $member->id, 'mission_id' => $mission,
                    'status' => $status, 'assigned_at' => now(), 'due_at' => $deadline, 'point_snapshot_json' => json_encode($snapshot)]);
                if ($status !== 'to_do') {
                    $submission = DB::table('mission_submissions')->insertGetId(['mission_assignment_id' => $assignment,
                        'version' => 1, 'content_url' => 'https://example.test/demo-content', 'status' => $status, 'submitted_at' => now()]);
                    if (in_array($status, ['approved', 'revision'], true)) {
                        DB::table('submission_reviews')->insert(['submission_id' => $submission, 'reviewer_id' => User::query()->where('role', User::OPERATIONAL_ADMIN)->sole()->id,
                            'decision' => $status, 'comment' => 'Catatan sintetis demonstrasi.', 'reviewed_at' => now()]);
                    }
                    if ($status === 'approved') {
                        PointRules::credit($member->id, $snapshot, 'demo:assignment:'.$assignment, $day, $user->id);
                    }
                }
            }
        }, 3);
    }
}
