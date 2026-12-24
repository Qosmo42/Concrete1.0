<?php

namespace App\Actions\Registrations;

use App\Enums\MemberRole;
use App\Enums\RegistrationStatus;
use App\Models\Competition;
use App\Models\Registration;
use App\Models\RegistrationStatusHistory;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class StartRegistration
{
    public function __construct(private readonly RegistrationAvailability $availability) {}

    public function handle(User $user, Competition $competition, bool $schoolConsentConfirmed = false): Registration
    {
        return DB::transaction(function () use ($user, $competition, $schoolConsentConfirmed): Registration {
            User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();
            $locked = Competition::query()->with('event')->lockForUpdate()->findOrFail($competition->id);
            $this->ensureAvailable($locked);
            if (! $schoolConsentConfirmed) {
                throw ValidationException::withMessages(['school_consent' => 'Pastikan persetujuan peserta dewasa dan persetujuan wali untuk peserta anak telah difasilitasi sekolah sebelum memasukkan data.']);
            }
            $sopHash = VerifySchoolConsent::sopHash();

            $draft = Registration::query()
                ->where('competition_id', $locked->id)
                ->where('user_id', $user->id)
                ->where('status', RegistrationStatus::Draft)
                ->lockForUpdate()
                ->first();

            if ($draft !== null) {
                if ($draft->processing_restricted_at !== null) {
                    throw ValidationException::withMessages(['registration' => 'Pemrosesan pendaftaran dibatasi. Hubungi panitia melalui kanal resmi.']);
                }
                if ($draft->school_consent_sop_sha256 !== $sopHash) {
                    $draft->forceFill(['school_consent_declared_at' => now(), 'school_consent_declared_by' => $user->id,
                        'school_consent_sop_sha256' => $sopHash])->save();
                }

                return $draft;
            }

            if (Registration::query()->where('user_id', $user->id)
                ->whereHas('competition', fn ($query) => $query->where('event_id', $locked->event_id))
                ->exists()) {
                throw ValidationException::withMessages(['registration' => 'Satu akun hanya dapat mengikuti satu perlombaan dalam edisi acara ini. Lihat pendaftaran yang sudah kamu buat.']);
            }

            $registration = new Registration;
            $registration->competition()->associate($locked);
            $registration->user()->associate($user);
            $registration->contact_email = $user->email;
            $registration->forceFill(['school_consent_declared_at' => now(),
                'school_consent_declared_by' => $user->id, 'school_consent_sop_sha256' => $sopHash]);
            $registration->save();

            $registration->members()->create([
                'full_name' => $user->name,
                'member_role' => MemberRole::Leader,
                'sort_order' => 0,
            ]);

            RegistrationStatusHistory::query()->create([
                'registration_id' => $registration->id,
                'from_status' => null,
                'to_status' => RegistrationStatus::Draft->value,
                'actor_user_id' => $user->id,
            ]);

            return $registration;
        }, attempts: 3);
    }

    private function ensureAvailable(Competition $competition): void
    {
        $result = $this->availability->forCompetition($competition);

        if (! $result['available']) {
            throw ValidationException::withMessages(['registration' => $result['reason']]);
        }
    }
}
