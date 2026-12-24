<?php

use App\Models\Competition;
use App\Models\CompetitionRequirement;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        $competitionIds = Competition::query()
            ->whereHas('event', fn ($event) => $event->where('year', 2027)->where('slug', 'plai-collectiva-2027'))
            ->whereIn('slug', ['plai-flaghunt', 'plaithon', 'plai-clash', 'plai-sonic'])
            ->pluck('id');

        CompetitionRequirement::query()->whereIn('competition_id', $competitionIds)
            ->whereIn('name', ['Kartu Identitas Siswa', 'Pas Foto Guru Pembimbing'])
            ->where('is_required', true)->update(['is_required' => false]);
        CompetitionRequirement::query()->whereIn('competition_id', $competitionIds)
            ->where('name', 'Pas Foto Peserta')
            ->where('description', 'Wajib untuk ketua dan peserta utama. Persyaratan untuk pemain cadangan belum dikonfirmasi.')
            ->update(['description' => 'Wajib bagi setiap ketua dan anggota tim.']);

        Competition::query()->whereIn('id', $competitionIds)->where('slug', 'plai-clash')
            ->where('substitute_documents_required', false)
            ->update(['substitute_documents_required' => true]);
    }

    public function down(): void
    {
        // The approved requirement must not be silently reverted.
    }
};
