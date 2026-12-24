<?php

namespace App\Services;

use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Enums\RequirementScope;
use App\Enums\RequirementType;
use App\Models\Competition;

class RegistrationAvailability
{
    /** @return array{available: bool, status: string, reason: ?string} */
    public function forCompetition(Competition $competition): array
    {
        $event = $competition->event;

        if ($event?->officially_closed_at !== null) {
            return $this->unavailable('Edisi acara telah ditutup secara resmi.', 'Pendaftaran ditutup');
        }

        if ($event === null || $event->status !== EventStatus::Published || $event->published_at === null || $event->published_at->isFuture()) {
            return $this->unavailable('Informasi event belum dipublikasikan.');
        }

        if ($event->end_at !== null && $event->end_at->isPast()) {
            return $this->unavailable('Event telah selesai.', 'Pendaftaran ditutup');
        }

        if ($competition->status !== CompetitionStatus::Published) {
            return $this->unavailable('Pendaftaran untuk perlombaan ini belum tersedia.');
        }

        if (! $competition->registration_enabled) {
            return $this->unavailable('Pendaftaran website belum diaktifkan oleh penyelenggara.');
        }

        if ($competition->registration_type === null) {
            return $this->unavailable('Format pendaftaran belum ditetapkan oleh penyelenggara.');
        }

        if ($competition->registration_opens_at === null || $competition->registration_closes_at === null) {
            return $this->unavailable('Periode pendaftaran belum ditetapkan oleh penyelenggara.');
        }

        if ($competition->registration_closes_at->lessThanOrEqualTo($competition->registration_opens_at)) {
            return $this->unavailable('Periode pendaftaran belum dikonfigurasi dengan benar.');
        }

        if (! $competition->hasCompleteRegistrationConfiguration()) {
            return $this->unavailable('Format, ukuran tim, kapasitas, atau periode pendaftaran belum lengkap.');
        }

        if ($competition->quota_policy === 'finite') {
            return $this->unavailable('Aturan penggunaan kapasitas terbatas belum dikonfigurasi.');
        }

        $requirements = $competition->relationLoaded('requirements')
            ? $competition->requirements
            : $competition->requirements()->get();

        if ($event->year === 2027) {
            $delegation = $requirements->where('name', 'Surat Delegasi Sekolah');
            $letter = $delegation->first();
            if ($delegation->count() !== 1 || $letter?->type !== RequirementType::Document
                || $letter->applies_to !== RequirementScope::Registration || ! $letter->is_required
                || $letter->allowed_mime_types !== ['application/pdf']
                || $letter->maximum_file_size_kb !== 20480 || $letter->group_key !== null) {
                return $this->unavailable('Surat Delegasi Sekolah wajib berupa PDF dengan batas 20 MiB.');
            }
            if ($event->slug === 'plai-collectiva-2027') {
                $individual = [
                    ['Pas Foto Peserta', RequirementScope::Participant, ['image/jpeg', 'image/png'], 2048],
                    ['Kartu Pelajar Peserta', RequirementScope::Participant, ['application/pdf', 'image/jpeg', 'image/png'], 5120],
                    ['Pas Foto Guru Pendamping', RequirementScope::Advisor, ['image/jpeg', 'image/png'], 2048],
                ];
                if ($competition->slug === 'plai-clash') {
                    $individual[] = ['Pas Foto Cadangan', RequirementScope::Substitute, ['image/jpeg', 'image/png'], 2048];
                    $individual[] = ['Kartu Pelajar Cadangan', RequirementScope::Substitute, ['application/pdf', 'image/jpeg', 'image/png'], 5120];
                }
                foreach ($individual as [$name, $scope, $mimeTypes, $sizeKb]) {
                    $matching = $requirements->where('name', $name);
                    $document = $matching->first();
                    if ($matching->count() !== 1 || $document?->type !== RequirementType::Document
                        || $document->applies_to !== $scope || ! $document->is_required
                        || $document->allowed_mime_types !== $mimeTypes || $document->maximum_file_size_kb !== $sizeKb
                        || $document->group_key !== null) {
                        return $this->unavailable('Persyaratan foto dan kartu pelajar per peserta belum lengkap.');
                    }
                }
                if ($competition->slug === 'plaithon') {
                    $proposal = $requirements->where('name', 'Proposal Inovasi');
                    $document = $proposal->first();
                    $integrity = $requirements->where('group_key', 'hackathon_integrity')->where('is_required', true);
                    if ($proposal->count() !== 1 || $document?->type !== RequirementType::Document
                        || $document->applies_to !== RequirementScope::Registration || ! $document->is_required
                        || $document->allowed_mime_types !== ['application/pdf'] || $document->maximum_file_size_kb !== 20480
                        || $integrity->isEmpty()) {
                        return $this->unavailable('Proposal dan dokumen integritas PLAITHON belum dikonfigurasi.');
                    }
                }
                if ($competition->slug === 'plai-sonic') {
                    $videos = $requirements->where('name', 'Video Audisi Band');
                    $video = $videos->first();
                    if ($videos->count() !== 1 || $video?->type !== RequirementType::Document
                        || $video->applies_to !== RequirementScope::Registration || $video->is_required
                        || $video->allowed_mime_types !== ['video/mp4'] || $video->maximum_file_size_kb !== 204800
                        || $video->group_key !== null) {
                        return $this->unavailable('Pengaturan unggahan video audisi belum lengkap.');
                    }
                }
            }
        }

        foreach ($requirements as $requirement) {
            if ($requirement->is_required && $requirement->type === RequirementType::Declaration) {
                return $this->unavailable('Persetujuan dan pernyataan peserta belum dikonfigurasi untuk diproses secara aman.');
            }

            if ($requirement->type === RequirementType::Document
                && (empty($requirement->allowed_mime_types) || $requirement->maximum_file_size_kb === null)) {
                return $this->unavailable('Pengaturan dokumen wajib belum lengkap.');
            }
        }

        foreach ($requirements->whereNotNull('group_key')->groupBy('group_key') as $group) {
            $combined = $group->where('group_option', 'combined')->contains(fn ($requirement): bool => $requirement->group_part === 'combined' && $requirement->is_required);
            $separateParts = $group->where('group_option', 'separate')->where('is_required', true)->pluck('group_part')->unique()->values()->all();
            $separate = in_array('pact', $separateParts, true) && in_array('ai_usage_log', $separateParts, true);
            if (! $combined && ! $separate) {
                return $this->unavailable('Grup alternatif dokumen belum dikonfigurasi lengkap.');
            }
        }

        if ($competition->registration_opens_at->isFuture()) {
            return $this->unavailable('Pendaftaran belum dibuka.', 'Belum dibuka');
        }

        if ($competition->registration_closes_at->lessThanOrEqualTo(now())) {
            return $this->unavailable('Periode pendaftaran telah berakhir.', 'Pendaftaran ditutup');
        }

        return ['available' => true, 'status' => 'Pendaftaran dibuka', 'reason' => null];
    }

    /** @return array{available: false, status: string, reason: string} */
    private function unavailable(string $reason, string $status = 'Informasi pendaftaran menyusul'): array
    {
        return ['available' => false, 'status' => $status, 'reason' => $reason];
    }
}
