<?php

namespace App\Actions\Competitions;

use App\Enums\RegistrationStatus;
use App\Models\AdminAudit;
use App\Models\Competition;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class ConfirmRequirements
{
    public function handle(User $actor, Competition $competition): void
    {
        Gate::forUser($actor)->authorize('update', $competition);
        DB::transaction(function () use ($actor, $competition): void {
            $locked = Competition::query()->lockForUpdate()->findOrFail($competition->id);
            abort_if($locked->registrations()->where('status', '!=', RegistrationStatus::Draft->value)->exists()
                || $locked->registration_requirements_confirmed, 422, 'Persyaratan tidak dapat dikonfirmasi setelah pendaftaran dikirim.');
            $locked->registration_requirements_confirmed = true;
            $locked->save();
            AdminAudit::create([
                'user_id' => $actor->id,
                'action' => 'competition.updated',
                'subject_type' => Competition::class,
                'subject_id' => $locked->id,
            ]);
        });
    }
}
