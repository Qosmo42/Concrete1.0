<?php

namespace App\Actions\Competitions;

use App\Enums\CompetitionStatus;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\User;
use App\Services\RegistrationAvailability;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class SetRegistrationActivation
{
    public function __construct(
        private RegistrationAvailability $availability,
    ) {}

    public function activate(User $actor, Competition $competition): void
    {
        Gate::forUser($actor)->authorize('update', $competition);

        DB::transaction(function () use ($actor, $competition): void {
            $locked = Competition::query()->with('event')->lockForUpdate()->findOrFail($competition->id);
            abort_unless($locked->event?->year === 2027, 422, 'Aktivasi ini hanya berlaku untuk edisi 2027.');
            abort_unless($locked->status === CompetitionStatus::Published, 422, 'Publikasikan informasi kompetisi terlebih dahulu.');
            abort_if($locked->registration_enabled, 422, 'Pendaftaran kompetisi sudah aktif.');
            $locked->registration_enabled = true;
            $state = $this->availability->forCompetition($locked);
            abort_if(! $state['available'] && $state['status'] !== 'Belum dibuka', 422, $state['reason'] ?? 'Pendaftaran belum siap.');
            $locked->save();
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'competition.registration_activated', 'subject_type' => Competition::class, 'subject_id' => $locked->id]);
        });
    }

    public function deactivate(User $actor, Competition $competition): void
    {
        Gate::forUser($actor)->authorize('update', $competition);
        DB::transaction(function () use ($actor, $competition): void {
            $locked = Competition::query()->lockForUpdate()->findOrFail($competition->id);
            abort_unless($locked->registration_enabled, 422);
            $locked->registration_enabled = false;
            $locked->save();
            AdminAudit::create(['user_id' => $actor->id, 'action' => 'competition.registration_deactivated', 'subject_type' => Competition::class, 'subject_id' => $locked->id]);
        });
    }
}
