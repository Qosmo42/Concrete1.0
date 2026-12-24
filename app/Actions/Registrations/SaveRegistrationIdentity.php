<?php

namespace App\Actions\Registrations;

use App\Enums\RegistrationType;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\User;
use App\Services\RegistrationAvailability;
use App\Support\IndonesianRegions;
use App\Support\RegistrationIdentityRules;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class SaveRegistrationIdentity
{
    public function __construct(private RegistrationAvailability $availability) {}

    /** @param array<string, mixed> $input */
    public function handle(User $actor, Registration $registration, array $input, bool $allowIncomplete = false): Registration
    {
        return DB::transaction(function () use ($actor, $registration, $input, $allowIncomplete): Registration {
            $competition = Competition::query()->with('event')->lockForUpdate()->findOrFail($registration->competition_id);
            $locked = Registration::query()->lockForUpdate()->findOrFail($registration->id);
            abort_unless($locked->user_id === $actor->id, 403);
            Gate::forUser($actor)->authorize('update', $locked);

            $result = $this->availability->forCompetition($competition);
            if (! $result['available']) {
                throw ValidationException::withMessages(['registration' => $result['reason']]);
            }

            $locked->setRelation('competition', $competition);
            $data = Validator::make($input, RegistrationIdentityRules::forRegistration($locked, $allowIncomplete))->validate();
            $provinceCode = array_key_exists('provinceCode', $data) ? $data['provinceCode'] : $locked->province_code;
            $regencyCode = array_key_exists('regencyCode', $data) ? $data['regencyCode'] : $locked->regency_code;
            $regions = app(IndonesianRegions::class);
            if (($provinceCode !== null && (! is_string($provinceCode) || ! array_key_exists($provinceCode, $regions->provinces())))
                || ($regencyCode !== null && (! is_string($provinceCode) || ! is_string($regencyCode) || ! $regions->contains($provinceCode, $regencyCode)))
                || (! $allowIncomplete && (($provinceCode === null) !== ($regencyCode === null)))) {
                throw ValidationException::withMessages(['regencyCode' => 'Kabupaten atau kota harus sesuai dengan provinsi yang dipilih.']);
            }
            $leader = $locked->members()->where('member_role', 'leader')->lockForUpdate()->firstOrFail();
            $leaderData = $data['leader'] ?? [];
            $leader->update([
                'full_name' => $leaderData['fullName'] ?? $leader->full_name,
                'nisn' => $leaderData['nisn'] ?? $leader->nisn,
                'school_name' => $leaderData['schoolName'] ?? $leader->school_name,
                'school_level' => $leaderData['schoolLevel'] ?? $leader->school_level,
                'game_id' => $leaderData['gameId'] ?? $leader->game_id,
                'game_server_id' => $leaderData['gameServerId'] ?? $leader->game_server_id,
                'game_nickname' => $leaderData['gameNickname'] ?? $leader->game_nickname,
                'instrument_roles' => $leaderData['instrumentRoles'] ?? $leader->instrument_roles,
            ]);
            $locked->update([
                'team_name' => $competition->registration_type === RegistrationType::Team ? ($data['teamName'] ?? $locked->team_name) : null,
                'contact_email' => $actor->email,
                'contact_phone' => $data['contactPhone'] ?? $locked->contact_phone,
                'school_name' => $data['schoolName'] ?? $locked->school_name,
                'province' => $provinceCode === null ? ($data['province'] ?? $locked->province) : $regions->provinces()[$provinceCode],
                'regency_city' => $regencyCode === null
                    ? ($data['regencyCity'] ?? (array_key_exists('regencyCode', $data) ? null : $locked->regency_city))
                    : $regions->regencies($provinceCode)[$regencyCode],
                'province_code' => $provinceCode,
                'regency_code' => $regencyCode,
                'school_address' => $data['schoolAddress'] ?? $locked->school_address,
                'audition_drive_url' => array_key_exists('auditionDriveUrl', $data) ? $data['auditionDriveUrl'] : $locked->audition_drive_url,
            ]);
            if ($locked->wasChanged('audition_drive_url')) {
                $locked->forceFill(['audition_drive_reviewed_by' => null, 'audition_drive_reviewed_at' => null])->save();
            }

            return $locked;
        }, attempts: 3);
    }
}
