<?php

namespace App\Actions\Registrations;

use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Models\AdminAudit;
use App\Models\Registration;
use App\Models\RegistrationStatusHistory;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class ManageWithdrawal
{
    public function requestTeamWithdrawal(User $actor, Registration $registration): void
    {
        DB::transaction(function () use ($actor, $registration): void {
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            Gate::forUser($actor)->authorize('requestWithdrawal', $locked);
            if (DB::table('participant_withdrawal_requests')->where('registration_id', $locked->id)->exists()) {
                throw ValidationException::withMessages(['withdrawal' => 'Permintaan pengunduran diri sudah dikirim.']);
            }
            DB::table('participant_withdrawal_requests')->insert([
                'registration_id' => $locked->id, 'requested_by' => $actor->id,
                'requested_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function withdrawTeam(User $actor, Registration $registration, array $input): void
    {
        Gate::forUser($actor)->authorize('withdraw', $registration);
        $data = Validator::make($input, [
            'channel_reference' => ['required', 'string', 'max:255'],
            'requested_at' => ['required', 'date', 'before_or_equal:now'],
            'identity_verified' => ['accepted'],
            'through_teacher_confirmed' => ['accepted'],
            'roster_impact_reviewed' => ['accepted'],
            'decision_reference' => ['required', 'string', 'max:255'],
            'response_reference' => ['required', 'string', 'max:255'],
        ])->validate();

        DB::transaction(function () use ($actor, $registration, $data): void {
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            Gate::forUser($actor)->authorize('withdraw', $locked);
            if ($locked->status === RegistrationStatus::Withdrawn || $locked->competition->event?->officially_closed_at !== null) {
                throw ValidationException::withMessages(['withdrawal' => 'Pengunduran diri tim tidak dapat diterapkan pada status atau edisi ini.']);
            }
            DB::table('registration_withdrawals')->insert([
                'registration_id' => $locked->id, 'scope' => 'team', 'status' => 'confirmed',
                'channel_reference' => $data['channel_reference'], 'requested_at' => $data['requested_at'],
                'verified_by' => $actor->id, 'verified_at' => now(),
                'decided_by' => $actor->id, 'decided_at' => now(),
                'decision_reference' => $data['decision_reference'], 'response_reference' => $data['response_reference'],
                'created_at' => now(), 'updated_at' => now(),
            ]);
            RegistrationStatusHistory::create([
                'registration_id' => $locked->id, 'from_status' => $locked->status->value,
                'to_status' => RegistrationStatus::Withdrawn->value, 'actor_user_id' => $actor->id,
                'participant_visible_note' => 'Pengunduran diri tim telah dikonfirmasi melalui panitia.',
            ]);
            $locked->forceFill(['status' => RegistrationStatus::Withdrawn])->save();
            DB::table('participant_withdrawal_requests')->where('registration_id', $locked->id)
                ->whereNull('completed_at')->update(['completed_at' => now(), 'updated_at' => now()]);
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'registration.team_withdrawn',
                'subject_type' => Registration::class, 'subject_id' => $locked->id]);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function recordIndividual(User $actor, Registration $registration, array $input): void
    {
        Gate::forUser($actor)->authorize('withdraw', $registration);
        $data = Validator::make($input, [
            'member_id' => ['required', 'integer'],
            'channel_reference' => ['required', 'string', 'max:255'],
            'requested_at' => ['required', 'date', 'before_or_equal:now'],
            'identity_verified' => ['accepted'],
        ])->validate();
        DB::transaction(function () use ($actor, $registration, $data): void {
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            Gate::forUser($actor)->authorize('withdraw', $locked);
            $member = $locked->members()->whereKey($data['member_id'])->lockForUpdate()->first();
            if ($locked->status === RegistrationStatus::Withdrawn || $locked->competition->event?->officially_closed_at !== null
                || $member === null || ! in_array($member->member_role, [MemberRole::Leader, MemberRole::Member, MemberRole::Substitute], true)) {
                throw ValidationException::withMessages(['member_id' => 'Peserta aktif tidak ditemukan pada pendaftaran ini.']);
            }
            if (DB::table('registration_withdrawals')->where('registration_id', $locked->id)
                ->where('member_id', $member->id)->where('status', 'roster_review_required')->exists()) {
                throw ValidationException::withMessages(['member_id' => 'Permintaan peserta ini masih menunggu peninjauan roster.']);
            }
            DB::table('registration_withdrawals')->insert([
                'registration_id' => $locked->id, 'member_id' => $member->id,
                'scope' => 'individual', 'status' => 'roster_review_required',
                'channel_reference' => $data['channel_reference'], 'requested_at' => $data['requested_at'],
                'verified_by' => $actor->id, 'verified_at' => now(),
                'created_at' => now(), 'updated_at' => now(),
            ]);
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'registration.individual_withdrawal_recorded',
                'subject_type' => Registration::class, 'subject_id' => $locked->id]);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function resolveIndividual(User $actor, Registration $registration, int $withdrawalId, array $input): void
    {
        Gate::forUser($actor)->authorize('withdraw', $registration);
        $data = Validator::make($input, [
            'decision' => ['required', 'in:confirmed,rejected'],
            'decision_reference' => ['required', 'string', 'max:255'],
            'response_reference' => ['required', 'string', 'max:255'],
        ])->validate();
        DB::transaction(function () use ($actor, $registration, $withdrawalId, $data): void {
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            Gate::forUser($actor)->authorize('withdraw', $locked);
            $request = DB::table('registration_withdrawals')->where('registration_id', $locked->id)
                ->where('id', $withdrawalId)->where('scope', 'individual')->where('status', 'roster_review_required')->lockForUpdate()->first();
            if ($request === null || $locked->competition->event?->officially_closed_at !== null) {
                throw ValidationException::withMessages(['withdrawal' => 'Permintaan individu yang dapat diputuskan tidak ditemukan.']);
            }
            if ($data['decision'] === 'confirmed') {
                if ($locked->members()->whereKey($request->member_id)->exists()) {
                    throw ValidationException::withMessages(['withdrawal' => 'Peserta masih tercatat. Selesaikan perubahan roster yang sah terlebih dahulu.']);
                }
                $mainCount = $locked->members()->whereIn('member_role', [MemberRole::Leader->value, MemberRole::Member->value])->count();
                if ($mainCount < ($locked->competition->minimum_members ?? 1)
                    || ! $locked->members()->where('member_role', MemberRole::Leader->value)->exists()) {
                    throw ValidationException::withMessages(['withdrawal' => 'Roster tersisa belum memenuhi aturan kompetisi.']);
                }
            }
            DB::table('registration_withdrawals')->where('id', $request->id)->update([
                'status' => $data['decision'], 'decided_by' => $actor->id, 'decided_at' => now(),
                'decision_reference' => $data['decision_reference'], 'response_reference' => $data['response_reference'],
                'updated_at' => now(),
            ]);
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'registration.individual_withdrawal_'.$data['decision'],
                'subject_type' => Registration::class, 'subject_id' => $locked->id]);
        }, attempts: 3);
    }
}
