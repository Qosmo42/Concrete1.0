@vite('resources/js/filament/document-upload.ts')

@php
    $registration = $this->registration()->loadMissing(['competition.event']);
    $competition = $registration->competition;
    $art = \App\Support\ParticipantPortalContent::competitionArt($competition->slug);
    $teamSize = \App\Support\ParticipantPortalContent::teamSizeLabel($competition);
    $feeLabel = \App\Support\ParticipantPortalContent::feeLabel($competition);
@endphp

<section class="collectiva-wizard-header-banner" aria-label="Informasi kompetisi pendaftaran">
    <div class="collectiva-wizard-banner-main">
        <div class="collectiva-wizard-banner-mascot" aria-hidden="true">
            @if ($art)
                <img src="{{ asset('images/collectiva/competitions/'.$art) }}" alt="" />
            @else
                <x-filament::icon icon="heroicon-o-trophy" />
            @endif
        </div>
        <div class="collectiva-wizard-banner-copy">
            <div class="collectiva-wizard-banner-badges">
                @if ($competition->event)
                    <span class="collectiva-wizard-edition-pill">{{ $competition->event->name }}</span>
                @endif
                <x-filament::badge :color="$registration->status->getColor()">
                    {{ $registration->status->getLabel() }}
                </x-filament::badge>
            </div>
            <h2>{{ $competition->name }}</h2>
            <p class="collectiva-wizard-reg-code">No. pendaftaran: <strong>{{ $registration->registration_code }}</strong></p>
        </div>
    </div>

    <dl class="collectiva-wizard-banner-facts">
        <div>
            <dt>Ukuran tim</dt>
            <dd>{{ $teamSize }}</dd>
        </div>
        <div>
            <dt>Biaya</dt>
            <dd @class(['is-free' => $competition->registration_fee_idr === 0])>{{ $feeLabel }}</dd>
        </div>
    </dl>
</section>

@if ($registration->status === \App\Enums\RegistrationStatus::RevisionRequired && filled($registration->review_notes))
    <div class="collectiva-wizard-revision-alert" role="note">
        <x-filament::icon icon="heroicon-o-exclamation-triangle" aria-hidden="true" />
        <div>
            <strong>Arahan revisi dari panitia</strong>
            <p>{{ $registration->review_notes }}</p>
        </div>
    </div>
@endif
