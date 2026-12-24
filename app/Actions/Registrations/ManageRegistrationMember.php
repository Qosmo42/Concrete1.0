<?php

namespace App\Actions\Registrations;

use App\Enums\MemberRole;
use App\Enums\RegistrationType;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\RegistrationMember;
use App\Models\User;
use App\Services\RegistrationAvailability;
use App\Support\RegistrationMemberRules;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class ManageRegistrationMember
{
    public function __construct(private RegistrationAvailability $availability) {}

    /** @param array<string, mixed> $input */
    public function create(User $actor, Registration $registration, array $input): RegistrationMember
    {
        Gate::forUser($actor)->authorize('createMember', $registration);
        $data = Validator::make($input, RegistrationMemberRules::forCreate($registration->competition, (string) ($input['memberRole'] ?? '')))->validate();

        return DB::transaction(function () use ($actor, $registration, $data): RegistrationMember {
            Competition::query()->lockForUpdate()->findOrFail($registration->competition_id);
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            Gate::forUser($actor)->authorize('update', $locked);
            $this->assertAvailable($locked);
            if ($locked->competition->registration_type !== RegistrationType::Team) {
                throw ValidationException::withMessages(['member' => 'Penambahan anggota hanya tersedia untuk perlombaan tim.']);
            }

            $role = MemberRole::from($data['memberRole']);
            $competition = $locked->competition;
            if ($role === MemberRole::Advisor) {
                if (! $competition->teacher_advisor_required || $locked->members()->where('member_role', MemberRole::Advisor)->exists()) {
                    throw ValidationException::withMessages(['member' => 'Pembimbing sudah terdaftar atau tidak berlaku untuk perlombaan ini.']);
                }
            } elseif ($role === MemberRole::Substitute) {
                $limit = $competition->substitute_limit;
                if ($limit === null || $locked->members()->where('member_role', MemberRole::Substitute)->count() >= $limit) {
                    throw ValidationException::withMessages(['member' => 'Batas pemain cadangan belum dikonfirmasi atau telah tercapai.']);
                }
            } else {
                $maximum = $competition->maximum_members;
                if ($maximum !== null) {
                    if ($competition->maximum_members_includes_leader === null) {
                        throw ValidationException::withMessages(['member' => 'Ketentuan apakah batas tim mencakup ketua belum dikonfirmasi.']);
                    }
                    $countedRoles = $competition->maximum_members_includes_leader
                        ? [MemberRole::Leader->value, MemberRole::Member->value]
                        : [MemberRole::Member->value];
                    if ($locked->members()->whereIn('member_role', $countedRoles)->count() >= $maximum) {
                        throw ValidationException::withMessages(['member' => 'Jumlah peserta utama telah mencapai batas yang ditetapkan.']);
                    }
                }
            }

            return $locked->members()->create($this->attributes($data) + [
                'member_role' => $role,
                'sort_order' => (int) $locked->members()->max('sort_order') + 1,
            ]);
        }, attempts: 3);
    }

    /** @param array<string, mixed> $input */
    public function update(User $actor, Registration $registration, RegistrationMember $member, array $input): void
    {
        abort_unless($member->registration_id === $registration->id, 404);
        Gate::forUser($actor)->authorize('update', $member);
        $data = Validator::make($input, RegistrationMemberRules::forUpdate($registration->competition, $member->member_role))->validate();

        DB::transaction(function () use ($actor, $registration, $member, $data): void {
            Competition::query()->lockForUpdate()->findOrFail($registration->competition_id);
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            Gate::forUser($actor)->authorize('update', $locked);
            $this->assertAvailable($locked);
            $target = $locked->members()->lockForUpdate()->findOrFail($member->id);
            Gate::forUser($actor)->authorize('update', $target);
            $attributes = $this->attributes($data);
            foreach (['gameNickname' => 'game_nickname', 'advisorSchoolStatus' => 'advisor_school_status', 'advisorPhone' => 'advisor_phone'] as $inputKey => $column) {
                if (! array_key_exists($inputKey, $data)) {
                    unset($attributes[$column]);
                }
            }
            $target->update($attributes);
        }, attempts: 3);
    }

    public function delete(User $actor, Registration $registration, RegistrationMember $member): void
    {
        abort_unless($member->registration_id === $registration->id, 404);
        Gate::forUser($actor)->authorize('delete', $member);
        DB::transaction(function () use ($actor, $registration, $member): void {
            Competition::query()->lockForUpdate()->findOrFail($registration->competition_id);
            $locked = Registration::query()->with('competition.event')->lockForUpdate()->findOrFail($registration->id);
            Gate::forUser($actor)->authorize('update', $locked);
            $this->assertAvailable($locked);
            $target = $locked->members()->lockForUpdate()->findOrFail($member->id);
            Gate::forUser($actor)->authorize('delete', $target);
            if ($target->documents()->exists()) {
                throw ValidationException::withMessages(['member' => 'Hapus dokumen anggota terlebih dahulu sebelum menghapus anggota.']);
            }
            $target->delete();
        }, attempts: 3);
    }

    /** @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    private function attributes(array $data): array
    {
        return [
            'full_name' => $data['fullName'],
            'nisn' => $data['nisn'] ?? null,
            'nip' => $data['nip'] ?? null,
            'school_name' => $data['schoolName'] ?? null,
            'school_level' => $data['schoolLevel'] ?? null,
            'game_id' => $data['gameId'] ?? null,
            'game_server_id' => $data['gameServerId'] ?? null,
            'game_nickname' => $data['gameNickname'] ?? null,
            'advisor_school_status' => $data['advisorSchoolStatus'] ?? null,
            'advisor_phone' => $data['advisorPhone'] ?? null,
            'instrument_roles' => $data['instrumentRoles'] ?? null,
        ];
    }

    private function assertAvailable(Registration $registration): void
    {
        $result = $this->availability->forCompetition($registration->competition);
        if (! $result['available']) {
            throw ValidationException::withMessages(['registration' => $result['reason']]);
        }
    }
}
