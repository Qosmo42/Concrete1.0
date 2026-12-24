@php
    $registration = $getRecord()->fresh(['competition.event', 'competition.requirements', 'members', 'documents.member', 'documents.requirement']);
    $items = app(\App\Support\RegistrationChecklist::class)->items($registration);
    $totalCount = count($items);
    $completeCount = collect($items)->where('complete', true)->count();
    $percentage = $totalCount > 0 ? (int) round(($completeCount / $totalCount) * 100) : 0;
    $uploadedDocuments = $registration->documents->where('upload_status', 'uploaded');
    $leaderName = $registration->members->firstWhere('member_role', \App\Enums\MemberRole::Leader)?->full_name;
@endphp

<section class="collectiva-finalization-card" aria-label="Ringkasan kelengkapan dan pengiriman">
    <div class="collectiva-finalization-header">
        <div>
            <span class="collectiva-eyebrow">Ringkasan kelengkapan</span>
            <h3>Periksa kesiapan pendaftaran sebelum mengirim</h3>
        </div>
        <div class="collectiva-finalization-score">
            <strong>{{ $percentage }}%</strong>
            <span>{{ $completeCount }}/{{ $totalCount }} lengkap</span>
        </div>
    </div>

    <div
        class="collectiva-progress-track"
        role="progressbar"
        aria-label="Persentase kelengkapan pendaftaran"
        aria-valuenow="{{ $percentage }}"
        aria-valuemin="0"
        aria-valuemax="100"
    >
        <div @class(['collectiva-progress-fill', 'is-complete' => $percentage === 100]) style="width: {{ $percentage }}%"></div>
    </div>

    <ul class="collectiva-checklist-grid">
        @foreach ($items as $item)
            @php
                $targetStep = match (true) {
                    str_starts_with($item['label'], 'Identitas') => 0,
                    str_starts_with($item['label'], 'Susunan peserta') => 1,
                    str_starts_with($item['label'], 'Guru pendamping') || str_contains($item['label'], 'Guru Pendamping') => 2,
                    $leaderName && str_ends_with($item['label'], ' · '.$leaderName) => 0,
                    str_contains($item['label'], ' · ') => 1,
                    default => null,
                };
            @endphp
            <li @class(['collectiva-checklist-item', $item['complete'] ? 'is-complete' : 'is-incomplete'])>
                <span class="collectiva-checklist-icon" aria-hidden="true">
                    @if ($item['complete'])
                        <x-filament::icon icon="heroicon-o-check-circle" />
                    @else
                        <x-filament::icon icon="heroicon-o-clock" />
                    @endif
                </span>
                <div class="collectiva-checklist-copy">
                    <strong>{{ $item['label'] }}</strong>
                    <span>{{ $item['complete'] ? 'Lengkap' : 'Belum lengkap' }}</span>
                </div>
                @if (! $item['complete'] && $targetStep !== null)
                    <button type="button" class="collectiva-checklist-jump" x-on:click="goToStep(getSteps()[{{ $targetStep }}])">
                        Lengkapi →
                    </button>
                @endif
            </li>
        @endforeach
    </ul>

    <div class="collectiva-final-doc-summary">
        <div class="collectiva-final-doc-head">
            <h4>Ringkasan berkas terunggah</h4>
            <span>{{ $uploadedDocuments->count() }} berkas tercatat</span>
        </div>

        @if ($uploadedDocuments->isNotEmpty() || filled($registration->audition_drive_url))
            <div class="collectiva-final-doc-list">
                @foreach ($uploadedDocuments as $document)
                    <div class="collectiva-final-doc-row">
                        <div class="collectiva-final-doc-name">
                            <strong>{{ $document->requirement?->name ?? 'Dokumen' }}</strong>
                            <span>{{ $document->member?->full_name ? $document->member->full_name.' · ' : 'Dokumen tim · ' }}{{ $document->original_filename }}</span>
                        </div>
                        <div class="collectiva-doc-badges">
                            <x-filament::badge :color="\App\Support\DocumentStatusLabel::securityBadgeColor($document->security_status)">
                                {{ \App\Support\DocumentStatusLabel::security($document->security_status) }}
                            </x-filament::badge>
                            <x-filament::badge :color="\App\Support\DocumentStatusLabel::reviewBadgeColor($document->review_status)">
                                {{ \App\Support\DocumentStatusLabel::review($document->review_status) }}
                            </x-filament::badge>
                        </div>
                    </div>
                @endforeach

                @if (filled($registration->audition_drive_url))
                    <div class="collectiva-final-doc-row">
                        <div class="collectiva-final-doc-name">
                            <strong>Tautan Video Audisi Google Drive</strong>
                            <span>{{ $registration->audition_drive_url }}</span>
                        </div>
                        <div class="collectiva-doc-badges">
                            <x-filament::badge color="info">Menunggu pemeriksaan manual panitia</x-filament::badge>
                        </div>
                    </div>
                @endif
            </div>
        @else
            <p class="collectiva-inline-muted-note">Belum ada berkas yang diunggah pada pendaftaran ini.</p>
        @endif
    </div>
</section>
