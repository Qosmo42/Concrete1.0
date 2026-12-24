<?php

namespace Database\Seeders;

use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Models\Competition;
use App\Models\CompetitionRequirement;
use App\Models\Event;
use Illuminate\Database\Seeder;

class CompetitionBusinessRulesSeeder extends Seeder
{
    public function run(): void
    {
        $event = Event::query()->where('year', 2027)->first();
        if ($event === null) {
            return;
        }

        $definitions = [
            'plai-flaghunt' => ['minimum_members' => 2, 'maximum_members' => 3],
            'plai-clash' => [
                'minimum_members' => 5,
                'maximum_members' => 5,
                'maximum_members_includes_leader' => true,
                'substitute_limit' => 1,
                'substitutes_required' => false,
                'substitute_documents_required' => true,
                'game_id_required' => true,
                'server_zone_id_required' => true,
            ],
            'plaithon' => ['minimum_members' => 2, 'maximum_members' => 5, 'finalist_limit' => 10],
            'plai-sonic' => [
                'minimum_members' => 3,
                'maximum_members' => 8,
                'instrument_roles_required' => true,
                'finalist_limit' => 10,
            ],
        ];

        foreach ($definitions as $slug => $specific) {
            $competition = Competition::query()->where('event_id', $event->id)->where('slug', $slug)->first();
            if ($competition === null) {
                continue;
            }

            $settings = array_merge([
                'registration_type' => 'team',
                'team_size_configured' => true,
                'minimum_members_configured' => true,
                'maximum_members_includes_leader' => true,
                'teacher_advisor_required' => true,
                'revision_deadline_at' => OfficialEventInformationSeeder::competitionDefinitions()[$slug]['registration_closes_at'],
            ], $specific);

            if (empty($competition->eligible_school_levels)) {
                $settings['eligible_school_levels'] = ['sma', 'smk', 'ma', 'sederajat'];
            }

            $competition->forceFill($settings)->save();

            $this->upsertRequirement($competition, 'Kartu Pelajar Peserta', 'participant', ['application/pdf', 'image/jpeg', 'image/png'], 5120, 'Wajib untuk setiap ketua dan anggota tim.');
            $this->upsertRequirement($competition, 'Pas Foto Peserta', 'participant', ['image/jpeg', 'image/png'], 2048, 'Wajib untuk setiap ketua dan anggota tim.');
            if ($slug === 'plai-clash') {
                $this->upsertRequirement($competition, 'Pas Foto Cadangan', 'substitute', ['image/jpeg', 'image/png'], 2048, 'Wajib untuk setiap pemain cadangan yang didaftarkan.');
                $this->upsertRequirement($competition, 'Kartu Pelajar Cadangan', 'substitute', ['application/pdf', 'image/jpeg', 'image/png'], 5120, 'Wajib untuk setiap pemain cadangan yang didaftarkan.');
            }

            if ($slug === 'plaithon') {
                $this->upsertRequirement($competition, 'Proposal Inovasi', 'registration', ['application/pdf'], 20480, 'Berkas proposal inovasi dalam format PDF.');
                $this->upsertRequirement($competition, 'Pakta Integritas', 'registration', ['application/pdf'], 10240, 'Templat dan struktur lampiran menunggu konfirmasi penyelenggara.', ['hackathon_integrity', 'separate', 'pact']);
                $this->upsertRequirement($competition, 'AI Usage Log', 'registration', ['application/pdf'], 10240, 'Templat dan struktur lampiran menunggu konfirmasi penyelenggara.', ['hackathon_integrity', 'separate', 'ai_usage_log']);
                $this->upsertRequirement($competition, 'Pakta Integritas & AI Usage Log (Gabungan)', 'registration', ['application/pdf'], 10240, 'Opsi gabungan; struktur lampiran resmi masih menunggu konfirmasi penyelenggara.', ['hackathon_integrity', 'combined', 'combined']);
            }

        }
    }

    /**
     * @param  list<string>  $mimeTypes
     * @param  array{0: string, 1: string, 2: string}|null  $group
     */
    private function upsertRequirement(Competition $competition, string $name, string $scope, array $mimeTypes, int $maximumKb, string $description, ?array $group = null): void
    {
        $requirement = CompetitionRequirement::query()->firstOrCreate(
            ['competition_id' => $competition->id, 'name' => $name],
            [
                'description' => $description,
                'type' => RequirementType::Document,
                'applies_to' => RequirementScope::from($scope),
                'is_required' => true,
                'allowed_mime_types' => $mimeTypes,
                'maximum_file_size_kb' => $maximumKb,
                'sort_order' => 0,
            ],
        );
        if ($group !== null && $requirement->group_key === null) {
            $requirement->forceFill(['group_key' => $group[0], 'group_option' => $group[1], 'group_part' => $group[2]])->save();
        }
    }
}
