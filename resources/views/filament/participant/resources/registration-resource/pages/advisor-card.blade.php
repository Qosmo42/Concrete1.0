@php
    $advisor = $getRecord();
    $registration = $advisor->registration;
    $competition = $registration->competition;
    $availability = app(\App\Services\RegistrationAvailability::class)->forCompetition($competition);
    $editable = auth()->user()?->can('update', $registration) && $availability['available'];

    $advisorRequirements = $competition->requirements
        ->where('type', \App\Enums\RequirementType::Document)
        ->filter(fn ($req): bool => $req->applies_to === \App\Enums\RequirementScope::Advisor)
        ->sortBy('sort_order');
@endphp

<div class="collectiva-advisor-card" x-on:registration-documents-changed="$wire.$refresh()">
    <div class="collectiva-member-card-head">
        <div class="collectiva-member-title-wrap">
            <span class="collectiva-member-role-pill is-advisor">Guru Pendamping</span>
            <h3>{{ $advisor->full_name }}</h3>
        </div>
    </div>

    <dl class="collectiva-member-meta-grid">
        <div>
            <dt>NIP / Identitas Pegawai</dt>
            <dd>{{ $advisor->nip ?: 'Belum diisi' }}</dd>
        </div>
        <div>
            <dt>Status Sekolah</dt>
            <dd>{{ match ($advisor->advisor_school_status) { 'negeri' => 'Negeri', 'swasta' => 'Swasta', default => 'Belum diisi' } }}</dd>
        </div>
        <div>
            <dt>Nomor WhatsApp Guru</dt>
            <dd>{{ $advisor->advisor_phone ?: 'Belum diisi' }}</dd>
        </div>
        <div>
            <dt>Sekolah</dt>
            <dd>{{ $advisor->school_name ?: 'Belum diisi' }}</dd>
        </div>
    </dl>

    @if ($advisorRequirements->isNotEmpty())
        <div class="collectiva-member-docs">
            @foreach ($advisorRequirements as $requirement)
                @include('filament.participant.resources.registration-resource.pages.partials.secure-uploader', [
                    'registration' => $registration,
                    'requirement' => $requirement,
                    'editable' => $editable,
                    'fixedMember' => $advisor,
                    'compact' => true,
                ])
            @endforeach
        </div>
    @endif
</div>
