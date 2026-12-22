<?php

namespace Tests\MySql;

use App\Models\Program;
use App\Models\ProgramMember;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\Support\ApiTestLog;

abstract class PhaseTwoTestCase extends MySqlTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(self::policy());
        DB::table('point_rules')->where('event_type', 'referral_bonus')->update(['points' => 30]);
    }

    public static function policy(): array
    {
        return [
            'hai_phase2.pic_approved' => true, 'hai_phase2.redemptions_enabled' => true,
            'hai_phase2.vouchers_enabled' => true, 'hai_phase2.approval_required' => true,
            'hai_phase2.claim_ttl_hours' => 24, 'hai_phase2.refund_expired' => true,
            'hai_phase2.allow_issued_reversal' => false,
            'hai_phase2.referrals_enabled' => true, 'hai_phase2.notifications_enabled' => true,
            'hai_phase2.referral_bonus_cap' => 30,
            'hai_phase2.referral_invite_cap' => 5,
            'hai_phase2.referral_hash_key' => 'mysql-phase2-synthetic-referral-key-v1',
            'hai_phase2.reminders_enabled' => true, 'hai_phase2.checkin_reminder_hour' => 18,
            'hai.policies.program_terms' => ['version' => 'mysql-v1', 'url' => 'https://example.test/program-terms'],
            'hai.policies.progress_data' => ['version' => 'mysql-v1', 'url' => 'https://example.test/progress-data'],
        ];
    }

    protected function member(int $balance = 100, ?Program $program = null): ProgramMember
    {
        if ($program === null) {
            $program = Program::query()->findOrFail(DB::table('programs')->insertGetId([
                'name' => 'MySQL concurrency', 'timezone' => 'Asia/Jakarta',
            ]));
        }
        $user = User::factory()->create(['status' => 'active']);
        $member = $user->programMemberships()->create([
            'program_id' => $program->id, 'status' => 'active',
            'start_date' => now()->subDays(10)->toDateString(), 'end_date' => now()->addDays(60)->toDateString(),
        ])->refresh();
        DB::table('point_transactions')->insert([
            'program_member_id' => $member->id, 'event_type' => 'fixture_credit', 'points_delta' => $balance,
            'ranking_eligible' => false, 'idempotency_key' => 'mysql-fixture:'.$member->id, 'created_at' => now(),
        ]);

        return $member;
    }

    protected function reward(ProgramMember $member, array $attributes = []): object
    {
        $id = DB::table('rewards')->insertGetId($attributes + [
            'program_id' => $member->program_id, 'name' => 'MySQL concurrency reward', 'reward_type' => 'voucher',
            'point_cost' => 100, 'stock' => 1, 'is_active' => true, 'per_member_quota' => 5,
            'starts_at' => now()->subDay(), 'expires_at' => now()->addDays(10), 'terms' => 'Synthetic fixture.',
        ]);

        return DB::table('rewards')->find($id);
    }

    protected function claimJob(ProgramMember $member, object $reward, string $key): array
    {
        return ['operation' => 'claim', 'arguments' => [$member->user_id, $member->public_id, $reward->public_id, $key]];
    }

    protected function race(array $jobs, string $lockTable, int $lockId, ?callable $whileBlocked = null): array
    {
        $this->assertCount(2, $jobs);
        $settings = Isolation::settings();
        $directory = $settings['run'].'/race-'.bin2hex(random_bytes(8));
        mkdir($directory);
        $workers = [];
        $outputBytes = [0, 0];
        $monitor = Isolation::connect(true);
        DB::beginTransaction();

        try {
            $this->assertNotNull(DB::table($lockTable)->where('id', $lockId)->lockForUpdate()->first());
            foreach ($jobs as $index => $job) {
                $path = $directory.'/worker-'.$index.'.json';
                file_put_contents($path, json_encode([...$job, 'now' => now()->toIso8601String()], JSON_THROW_ON_ERROR));
                $worker = new Process([PHP_BINARY, __DIR__.'/worker.php', $path], dirname(__DIR__, 2));
                $worker->setTimeout(30);
                $workers[] = $worker;
                $worker->start(function (string $type, string $output) use (&$outputBytes, $index): void {
                    $outputBytes[$index] += strlen($output);
                    if ($outputBytes[$index] > 8192) {
                        throw new \RuntimeException('Isolated worker exceeded its 8 KiB output limit.');
                    }
                });
            }

            $deadline = microtime(true) + 15;
            do {
                $ready = glob($directory.'/*.ready');
                foreach ($workers as $worker) {
                    if (! $worker->isRunning()) {
                        $this->fail('Worker exited before barrier: '.$worker->getOutput().$worker->getErrorOutput());
                    }
                }
                if (count($ready) === 2) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
            $this->assertCount(2, $ready, 'Both workers must boot the isolated application before the barrier opens.');
            $connectionIds = array_map(fn (string $path) => (int) file_get_contents($path), $ready);
            $this->assertCount(2, array_unique($connectionIds));
            file_put_contents($directory.'/go', 'go');

            $waits = $monitor->prepare('SELECT COUNT(DISTINCT t.PROCESSLIST_ID)
                FROM performance_schema.data_lock_waits w JOIN performance_schema.threads t
                ON t.THREAD_ID = w.REQUESTING_THREAD_ID WHERE t.PROCESSLIST_ID IN (?, ?)');
            $deadline = microtime(true) + 10;
            do {
                $waits->execute($connectionIds);
                $blocked = (int) $waits->fetchColumn();
                if ($blocked === 2) {
                    break;
                }
                usleep(20000);
            } while (microtime(true) < $deadline);
            $this->assertSame(2, $blocked, 'Both application service calls must contend on real InnoDB row locks.');
            if ($whileBlocked !== null) {
                $whileBlocked();
            }
            DB::commit();

            $results = [];
            foreach ($workers as $worker) {
                $worker->wait();
                $this->assertSame(0, $worker->getExitCode(), $worker->getErrorOutput());
                $results[] = json_decode($worker->getOutput(), true, 32, JSON_THROW_ON_ERROR);
            }

            return $results;
        } finally {
            if (DB::transactionLevel() > 0) {
                DB::rollBack();
            }
            foreach ($workers as $worker) {
                if ($worker->isRunning()) {
                    $worker->stop(0);
                }
            }
        }
    }

    protected function assertOutcomes(array $results, array $expected): void
    {
        $actual = array_column($results, 'status');
        sort($actual);
        sort($expected);
        try {
            $this->assertSame($expected, $actual, json_encode($results, JSON_THROW_ON_ERROR));
        } catch (\Throwable $failure) {
            ApiTestLog::serviceOutcomes($expected, $actual, false);
            throw $failure;
        }
        ApiTestLog::serviceOutcomes($expected, $actual, true);
    }

    protected function balance(ProgramMember $member): int
    {
        return (int) DB::table('point_transactions')->where('program_member_id', $member->id)->sum('points_delta');
    }
}
