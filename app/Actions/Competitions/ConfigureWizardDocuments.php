<?php

namespace App\Actions\Competitions;

use App\Actions\Content\ManageRequirement;
use App\Models\Competition;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class ConfigureWizardDocuments
{
    public function handle(User $actor, Competition $competition): int
    {
        Gate::forUser($actor)->authorize('update', $competition);

        return DB::transaction(function () use ($actor, $competition): int {
            $locked = Competition::query()->with('event')->lockForUpdate()->findOrFail($competition->id);
            Gate::forUser($actor)->authorize('update', $locked);
            abort_unless($locked->event?->slug === 'plai-collectiva-2027' && $locked->event->year === 2027
                && $locked->event->officially_closed_at === null
                && in_array($locked->slug, ['plai-flaghunt', 'plaithon', 'plai-clash', 'plai-sonic'], true), 422);
            $definitions = [
                ['Pas Foto Guru Pendamping', 'advisor', ['image/jpeg', 'image/png'], 2048, true, null, null, null,
                    'Batas 2 MiB bersifat sementara dan menunggu persetujuan penyelenggara.'],
            ];
            if ($locked->slug === 'plaithon') {
                $definitions[] = ['Proposal Inovasi', 'registration', ['application/pdf'], 20480, true, null, null, null,
                    'Batas 20 MiB bersifat sementara dan menunggu persetujuan penyelenggara.'];
                $definitions[] = ['Pakta Integritas & AI Usage Log (Gabungan)', 'registration', ['application/pdf'], 20480, true,
                    'hackathon_integrity', 'combined', 'combined', 'Lampirkan pernyataan tidak menggunakan AI apabila berlaku. Batas sementara menunggu persetujuan.'];
                $definitions[] = ['Pakta Integritas', 'registration', ['application/pdf'], 20480, true,
                    'hackathon_integrity', 'separate', 'pact', 'Batas sementara menunggu persetujuan.'];
                $definitions[] = ['AI Usage Log', 'registration', ['application/pdf'], 20480, true,
                    'hackathon_integrity', 'separate', 'ai_usage_log', 'Lampirkan pernyataan tidak menggunakan AI apabila berlaku. Batas sementara menunggu persetujuan.'];
            }
            if ($locked->slug === 'plai-sonic') {
                $definitions[] = ['Video Audisi Band', 'registration', ['video/mp4'], 204800, false, null, null, null,
                    'Unggah MP4 maksimal 200 MiB atau gunakan tautan Google Drive yang dapat diakses panitia.'];
            }
            $created = 0;
            foreach ($definitions as [$name, $scope, $mime, $max, $required, $group, $option, $part, $description]) {
                $matches = $locked->requirements()->where('name', $name)->get();
                if ($matches->count() > 1) {
                    throw ValidationException::withMessages(['requirements' => 'Persyaratan duplikat perlu ditinjau oleh panitia.']);
                }
                if ($matches->isNotEmpty()) {
                    continue;
                }
                app(ManageRequirement::class)->create($actor, ['competition_id' => $locked->id,
                    'name' => $name, 'description' => $description, 'type' => 'document', 'applies_to' => $scope,
                    'allowed_mime_types' => $mime, 'maximum_file_size_kb' => $max, 'is_required' => $required,
                    'sort_order' => 0, 'group_key' => $group, 'group_option' => $option, 'group_part' => $part]);
                $created++;
            }

            return $created;
        }, attempts: 3);
    }
}
