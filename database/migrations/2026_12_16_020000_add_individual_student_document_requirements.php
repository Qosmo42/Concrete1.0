<?php

use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $event = Event::query()->where('year', 2027)->where('slug', 'plai-collectiva-2027')->first();
        if ($event === null) {
            return;
        }

        DB::transaction(function () use ($event): void {
            $competitions = Competition::query()->where('event_id', $event->id)
                ->whereIn('slug', ['plai-flaghunt', 'plaithon', 'plai-clash', 'plai-sonic'])
                ->lockForUpdate()->get();

            foreach ($competitions as $competition) {
                $requirements = [
                    ['Pas Foto Peserta', 'participant', ['image/jpeg', 'image/png'], 2048],
                    ['Kartu Pelajar Peserta', 'participant', ['application/pdf', 'image/jpeg', 'image/png'], 5120],
                ];
                if ($competition->slug === 'plai-clash') {
                    $requirements[] = ['Pas Foto Cadangan', 'substitute', ['image/jpeg', 'image/png'], 2048];
                    $requirements[] = ['Kartu Pelajar Cadangan', 'substitute', ['application/pdf', 'image/jpeg', 'image/png'], 5120];
                }
                foreach ($requirements as $index => [$name, $scope, $mime, $size]) {
                    $existing = CompetitionRequirement::query()->where('competition_id', $competition->id)->where('name', $name)->first();
                    if ($existing !== null) {
                        if ($existing->type->value !== 'document' || $existing->applies_to->value !== $scope
                            || ! $existing->is_required || $existing->allowed_mime_types !== $mime
                            || $existing->maximum_file_size_kb !== $size || $existing->group_key !== null) {
                            throw new RuntimeException("Conflicting student document requirement: {$competition->slug} / {$name}");
                        }

                        continue;
                    }
                    CompetitionRequirement::query()->create([
                        'competition_id' => $competition->id,
                        'name' => $name,
                        'description' => $scope === 'substitute'
                            ? 'Wajib bagi setiap pemain cadangan yang didaftarkan.'
                            : 'Wajib bagi setiap ketua dan anggota tim.',
                        'type' => 'document',
                        'applies_to' => $scope,
                        'is_required' => true,
                        'allowed_mime_types' => $mime,
                        'maximum_file_size_kb' => $size,
                        'sort_order' => 100 + $index,
                    ]);
                }
            }
        });
    }

    public function down(): void
    {
        // Preserve uploaded documents and historical requirement records.
    }
};
