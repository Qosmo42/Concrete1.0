<?php

namespace App\Console\Commands;

use App\Models\ProgramMember;
use App\Support\AuditLog;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class HaiMaintenance extends Command
{
    protected $signature = 'hai:maintenance';

    protected $description = 'Process owner erasure and retention.';

    public function handle(): int
    {
        $retention = filter_var(config('hai.tracker_retention_days'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 3650]]);
        $referralRetention = filter_var(config('hai.referral_retention_days'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 3650]]);
        if (! $retention || ! $referralRetention) {
            $this->error('Retention policy is unavailable.');

            return self::FAILURE;
        }
        foreach (DB::table('privacy_requests')->where('type', 'delete_tracker')->where('status', 'pending')->lazyById(100) as $request) {
            $this->erase($request->program_member_id, $request->id);
        }
        foreach (ProgramMember::query()->where('end_date', '<', now()->subDays($retention)->toDateString())->lazyById(100) as $member) {
            $this->erase($member->id, null);
        }
        DB::table('kol_registrations')->whereNull('program_member_id')->where('created_at', '<', now()->subDays($retention))
            ->update(['initial_weight_kg' => null, 'initial_height_cm' => null]);
        foreach (DB::table('private_file_deletions')->lazyById(100) as $file) {
            if (Storage::disk('local')->delete($file->file_key)) {
                DB::table('private_file_deletions')->where('id', $file->id)->delete();
            }
        }
        DB::table('account_invitations')->where('expires_at', '<=', now())->whereNotNull('phone_e164')->update(['phone_e164' => null]);
        foreach (DB::table('referral_invites as r')->join('program_members as pm', 'pm.id', '=', 'r.referrer_program_member_id')
            ->where('pm.end_date', '<', now()->subDays($referralRetention)->toDateString())->whereNull('r.contact_erased_at')
            ->select('r.id')->orderBy('r.id')->lazyById(100, 'r.id', 'id') as $referral) {
            DB::transaction(function () use ($referral): void {
                $record = DB::table('referral_invites')->where('id', $referral->id)->lockForUpdate()->first();
                DB::table('referral_candidates')->where('referral_invite_id', $record->id)->delete();
                DB::table('referral_invites')->where('id', $record->id)->update([
                    'candidate_contact_hash' => 'erased:'.bin2hex(random_bytes(32)), 'contact_erased_at' => now()]);
                AuditLog::record(null, 'referral.contact_erased', 'referral_invite', $record->id, 'Program retention elapsed.', [], []);
            }, 3);
        }

        return self::SUCCESS;
    }

    private function erase(int $memberId, ?int $requestId): void
    {
        DB::transaction(function () use ($memberId, $requestId): void {
            $member = ProgramMember::query()->whereKey($memberId)->lockForUpdate()->firstOrFail();
            $request = $requestId ? DB::table('privacy_requests')->where('id', $requestId)->lockForUpdate()->first() : null;
            if ($request && $request->status !== 'pending') {
                return;
            }
            $count = 0;
            if ($member->initial_weight_kg !== null || $member->initial_height_cm !== null) {
                $member->forceFill(['initial_weight_kg' => null, 'initial_height_cm' => null])->save();
                $count++;
            }
            foreach (['weight_entries', 'activity_logs', 'progress_photos'] as $table) {
                $rows = DB::table($table)->where('program_member_id', $memberId);
                if ($table === 'progress_photos') {
                    foreach ((clone $rows)->get(['private_file_key']) as $photo) {
                        DB::table('private_file_deletions')->insertOrIgnore(['file_key' => $photo->private_file_key, 'created_at' => now()]);
                    }
                }
                $count += $rows->delete();
            }
            if ($requestId) {
                DB::table('privacy_requests')->where('id', $requestId)->update(['status' => 'completed', 'completed_at' => now()]);
            }
            if ($count || $requestId) {
                AuditLog::record($requestId ? $member->user_id : null, 'tracker.erased', 'program_member', $memberId,
                    $requestId ? 'Owner erasure request.' : 'Retention policy elapsed.', [], ['records_removed' => $count]);
            }
        }, 3);
    }
}
