<?php

namespace Database\Seeders;

use App\Models\User;
use App\Support\RewardRedemption;
use App\Support\VoucherLifecycle;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Local-only sample catalog, claims and vouchers for trying Rewards & Vouchers by hand.
 * Safe to re-run: rewards are matched by name, claims by idempotency key. Names end in "(Dummy)".
 */
class RewardsDemoSeeder extends Seeder
{
    private const REWARDS = [
        ['Voucher Belanja Rp50.000 (Dummy)', 'voucher', 100, 20, 2, 1, 30, true, 'Berlaku untuk satu kali belanja di toko mitra. Tidak dapat diuangkan. Contoh data lokal.'],
        ['Diskon 20% Produk Haiping (Dummy)', 'discount', 150, 15, 1, 7, 14, true, 'Diskon satu kali pakai untuk produk Haiping. Tidak dapat digabung promo lain. Contoh data lokal.'],
        ['Voucher Konsultasi Gizi (Dummy)', 'voucher', 250, 10, 1, 1, 30, true, 'Satu sesi konsultasi gizi 30 menit. Jadwal diatur bersama admin. Contoh data lokal.'],
        ['Tumbler HAI+ (Dummy)', 'gift', 300, 5, 1, 7, 7, true, 'Hadiah fisik dikirim manual oleh admin setelah klaim disetujui. Contoh data lokal.'],
        ['Totebag HAI+ (Dummy)', 'gift', 400, 8, 1, 1, 7, true, 'Hadiah fisik dikirim manual oleh admin setelah klaim disetujui. Contoh data lokal.'],
        ['Paket Merchandise Premium (Dummy)', 'gift', 1000, 3, 1, 30, 7, true, 'Paket merchandise lengkap. Tersedia setelah hari ke-30 program. Contoh data lokal.'],
        ['Voucher Promo Lama (Dummy)', 'voucher', 50, 5, 1, 1, 7, false, 'Contoh reward nonaktif; tidak tampil untuk member.'],
    ];

    // Earlier names this seeder used, renamed for a clearer catalog (reference: design/asset/UI rewards). A
    // rename-in-place keeps a re-run from leaving an orphaned old-named duplicate behind.
    private const RENAMES = [
        'Tumbler Eksklusif HAI+ (Dummy)' => 'Tumbler HAI+ (Dummy)',
    ];

    public function run(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('Rewards demo data runs only in the local environment.');
        }
        $admin = User::query()->where('role', User::OPERATIONAL_ADMIN)->where('status', 'active')->firstOrFail();
        // The seeder drives the real redemption code, which refuses to run while the feature is closed.
        config(['hai_phase2.pic_approved' => true, 'hai_phase2.rewards_enabled' => true,
            'hai_phase2.redemptions_enabled' => true, 'hai_phase2.vouchers_enabled' => true]);
        $program = DB::table('programs')->orderBy('id')->first();
        abort_if($program === null, 1, 'No program to attach rewards to.');

        foreach (self::RENAMES as $old => $new) {
            DB::table('rewards')->where('program_id', $program->id)->where('name', $old)->update(['name' => $new]);
        }

        $ids = [];
        foreach (self::REWARDS as [$name, $type, $cost, $stock, $quota, $day, $valid, $active, $terms]) {
            // Re-syncs descriptive fields on a re-run (so an edit to REWARDS above actually takes effect), but
            // never touches stock/stock_reserved on an existing row: those are live counters real claims moved.
            $payload = ['program_id' => $program->id, 'name' => $name, 'reward_type' => $type, 'point_cost' => $cost,
                'is_active' => $active, 'starts_at' => now()->subDay(), 'expires_at' => now()->addMonths(3),
                'per_member_quota' => $quota, 'minimum_program_day' => $day, 'fulfillment' => 'manual',
                'voucher_valid_days' => $valid, 'terms' => $terms];
            $existing = DB::table('rewards')->where('program_id', $program->id)->where('name', $name)->first('id');
            if ($existing) {
                DB::table('rewards')->where('id', $existing->id)->update($payload);
                $ids[$name] = $existing->id;
            } else {
                $ids[$name] = DB::table('rewards')->insertGetId($payload + ['stock' => $stock]);
            }
        }

        // Extra points so every KOL can try a redemption; not ranking-eligible, so the leaderboard is untouched.
        $members = DB::table('program_members')->where('program_id', $program->id)->where('status', 'active')->orderBy('id')->get();
        foreach ($members as $member) {
            DB::table('point_transactions')->insertOrIgnore(['program_member_id' => $member->id, 'event_type' => 'demo_credit',
                'points_delta' => 500, 'ranking_eligible' => false, 'idempotency_key' => 'demo-credit:'.$member->id, 'created_at' => now()]);
        }

        $reward = fn (string $name) => DB::table('rewards')->where('id', $ids[$name])->value('public_id');
        $claim = fn ($member, string $name, string $key) => RewardRedemption::claim($member->user_id, $member->public_id, $reward($name), $key)['record']->public_id;
        // A claim seeded on an earlier calendar day can now be stuck (its 24h approval window lapsed before
        // it was approved). That is a one-off local-data quirk, not an app bug: skip just that step and move on.
        $safely = function (callable $step): void {
            try {
                $step();
            } catch (HttpException) {
            }
        };
        [$first, $second, $third, $fourth] = [$members[0] ?? null, $members[1] ?? null, $members[2] ?? null, $members[3] ?? null];

        if ($first) {
            $safely(function () use ($claim, $admin, $first): void {
                $approved = $claim($first, 'Voucher Belanja Rp50.000 (Dummy)', 'demo-seed-1');
                RewardRedemption::transition($admin->id, $approved, 'approve', 'Contoh data lokal.');
            });
            $safely(fn () => $claim($first, 'Voucher Konsultasi Gizi (Dummy)', 'demo-seed-2'));
        }
        if ($second) {
            $safely(function () use ($claim, $admin, $second): void {
                $used = $claim($second, 'Diskon 20% Produk Haiping (Dummy)', 'demo-seed-3');
                RewardRedemption::transition($admin->id, $used, 'approve', 'Contoh data lokal.');
                $voucher = DB::table('issued_vouchers as v')->join('reward_claims as c', 'c.id', '=', 'v.reward_claim_id')
                    ->where('c.public_id', $used)->first(['v.public_id', 'v.code']);
                VoucherLifecycle::useVoucher($admin->id, $voucher->public_id, 'demo-seed-use-3', 'Contoh data lokal.');
            });
        }
        if ($third) {
            $safely(function () use ($claim, $admin, $third): void {
                $gift = $claim($third, 'Tumbler HAI+ (Dummy)', 'demo-seed-4');
                RewardRedemption::transition($admin->id, $gift, 'approve', 'Contoh data lokal.');
            });
        }
        if ($fourth) {
            $safely(fn () => $claim($fourth, 'Totebag HAI+ (Dummy)', 'demo-seed-5'));
        }
    }
}
