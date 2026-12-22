<?php

namespace Tests\MySql;

use App\Models\Program;
use App\Models\ProgramMember;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class RegistrationConcurrencyTest extends PhaseTwoTestCase
{
    private function link(): object
    {
        $program = Program::query()->findOrFail(DB::table('programs')->insertGetId([
            'name' => 'Isolated registration', 'timezone' => 'Asia/Jakarta', 'status' => 'active',
        ]));

        return (object) ['id' => $program->id, 'program_id' => $program->id, 'public_id' => $program->public_id,
            'start_date' => now('Asia/Jakarta')->toDateString(), 'end_date' => now('Asia/Jakarta')->addDays(89)->toDateString()];
    }

    private function job(object $link, array $extra = []): array
    {
        return ['operation' => 'register', 'arguments' => [['program_id' => $link->public_id, 'start_date' => $link->start_date, 'end_date' => $link->end_date], $extra + [
            'name' => 'Concurrent registration', 'email' => bin2hex(random_bytes(6)).'@example.test', 'phone' => '+628'.random_int(1000000000, 9999999999),
            'password' => 'SyntheticPassword123!', 'password_confirmation' => 'SyntheticPassword123!',
            'gender' => 'female',
            'initial_weight_kg' => '63.25', 'initial_height_cm' => '167.50',
            'consents' => ['program_terms' => ['version' => 'mysql-v1', 'accepted' => true],
                'progress_data' => ['version' => 'mysql-v1', 'accepted' => true]],
        ]]];
    }

    public function test_concurrent_same_identity_registration_creates_one_account_and_enrollment(): void
    {
        $link = $this->link();
        $job = $this->job($link);
        $this->assertOutcomes($this->race([$job, $job], 'programs', $link->id), [201, 409]);
        $this->assertSame(1, User::query()->where('email', $job['arguments'][1]['email'])->count());
        $member = ProgramMember::query()->where('program_id', $link->program_id)->sole();
        $this->assertSame('63.25', $member->initial_weight_kg);
        $this->assertSame('167.50', $member->initial_height_cm);
        $this->assertSame('active', $member->status);
        $this->assertSame(2, DB::table('user_consents')->where('user_id', $member->user_id)->count());
        $this->assertSame(1, DB::table('point_transactions')->where('program_member_id', $member->id)->count());
    }

    public function test_concurrent_canonical_phone_with_different_emails_is_unique(): void
    {
        $link = $this->link();
        $phone = '+628'.random_int(1000000000, 9999999999);
        $jobs = [$this->job($link, ['phone' => $phone]), $this->job($link, ['phone' => '0'.substr($phone, 3)])];
        $this->assertOutcomes($this->race($jobs, 'programs', $link->id), [201, 409]);
        $this->assertSame(1, User::query()->where('phone_e164', $phone)->count());
        $this->assertSame(1, ProgramMember::query()->where('program_id', $link->program_id)->count());
    }

    public function test_committed_program_archival_does_not_block_account_registration_or_login(): void
    {
        $link = $this->link();
        $job = $this->job($link);
        $this->assertOutcomes($this->race([$job, $job], 'programs', $link->id,
            fn () => DB::table('programs')->where('id', $link->id)->update(['status' => 'archived'])), [201, 409]);
        $this->assertSame(0, ProgramMember::query()->where('program_id', $link->program_id)->count());
    }

    public function test_different_cohorts_racing_past_duplicate_precheck_still_use_unique_constraints(): void
    {
        $first = $this->link();
        $second = $this->link();
        $barrier = $this->link()->program_id;
        $job = $this->job($first);
        $other = $this->job($second, ['email' => strtoupper($job['arguments'][1]['email'])]);
        $job['arguments'][] = $barrier;
        $other['arguments'][] = $barrier;
        $this->assertOutcomes($this->race([$job, $other], 'programs', $barrier), [201, 409]);
        $this->assertSame(1, User::query()->where('email', $job['arguments'][1]['email'])->count());
        $this->assertSame(1, ProgramMember::query()->whereIn('program_id', [$first->program_id, $second->program_id])->count());
    }

    public function test_concurrent_later_enrollment_completes_onboarding_exactly_once(): void
    {
        $link = $this->link();
        $user = User::factory()->create(['status' => 'active']);
        DB::table('kol_registrations')->insert(['user_id' => $user->id, 'initial_weight_kg' => '63.25',
            'initial_height_cm' => '167.50', 'created_at' => now()]);
        foreach (['program_terms', 'progress_data'] as $type) {
            DB::table('user_consents')->insert(['user_id' => $user->id, 'consent_type' => $type, 'policy_version' => 'mysql-v1', 'accepted_at' => now()]);
        }
        $cohort = ['program_id' => $link->public_id, 'start_date' => $link->start_date, 'end_date' => $link->end_date];
        $job = ['operation' => 'enrollRegistration', 'arguments' => [$user->id, $cohort]];
        $this->assertOutcomes($this->race([$job, $job], 'users', $user->id), [204, 204]);
        $member = ProgramMember::query()->where('user_id', $user->id)->sole();
        $this->assertSame('active', $member->status);
        $this->assertNotNull($member->joined_at);
        $this->assertSame('63.25', $member->initial_weight_kg);
        $this->assertSame(1, DB::table('point_transactions')->where('idempotency_key', 'onboarding:user:'.$user->id)->count());
    }
}
