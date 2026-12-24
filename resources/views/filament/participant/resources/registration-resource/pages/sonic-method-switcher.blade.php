@php
    $registration = $getRecord()->fresh(['competition.requirements', 'documents']);
    $availability = app(\App\Services\RegistrationAvailability::class)->forCompetition($registration->competition);
    $editable = auth()->user()?->can('update', $registration) && $availability['available'];
    $videoRequirement = $registration->competition->requirements->firstWhere('name', 'Video Audisi Band');
@endphp

<div class="collectiva-sonic-switcher">
    <div class="collectiva-sonic-methods" role="radiogroup" aria-label="Metode pengiriman video audisi">
        <button
            type="button"
            role="radio"
            x-bind:aria-checked="(sonicMethod === 'upload').toString()"
            x-on:click="sonicMethod = 'upload'"
            x-bind:class="{ 'is-active': sonicMethod === 'upload' }"
            class="collectiva-sonic-method-card"
        >
            <span class="collectiva-sonic-method-icon" aria-hidden="true">
                <x-filament::icon icon="heroicon-o-film" />
            </span>
            <span class="collectiva-sonic-method-copy">
                <strong>Unggah Video MP4</strong>
                <small>{{ \App\Support\DocumentStatusLabel::maxSize($videoRequirement?->maximum_file_size_kb) ?? 'Langsung di portal' }}</small>
            </span>
        </button>

        <button
            type="button"
            role="radio"
            x-bind:aria-checked="(sonicMethod === 'drive').toString()"
            x-on:click="sonicMethod = 'drive'"
            x-bind:class="{ 'is-active': sonicMethod === 'drive' }"
            class="collectiva-sonic-method-card"
        >
            <span class="collectiva-sonic-method-icon" aria-hidden="true">
                <x-filament::icon icon="heroicon-o-link" />
            </span>
            <span class="collectiva-sonic-method-copy">
                <strong>Tautan Google Drive</strong>
                <small>Gunakan tautan video yang dapat diakses panitia</small>
            </span>
        </button>
    </div>

    <div x-show="sonicMethod === 'upload'" x-cloak class="collectiva-sonic-upload-panel">
        @if ($videoRequirement)
            @include('filament.participant.resources.registration-resource.pages.partials.secure-uploader', [
                'registration' => $registration,
                'requirement' => $videoRequirement,
                'editable' => $editable,
                'fixedMember' => null,
                'compact' => false,
                'hideHeader' => true,
            ])
        @else
            <p class="collectiva-inline-muted-note">Unggah video MP4 belum dikonfigurasi untuk edisi ini. Gunakan tautan Google Drive.</p>
        @endif
    </div>
</div>
