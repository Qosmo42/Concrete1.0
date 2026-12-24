@php
    $member = $getRecord();
    $registration = $member->registration;
    $competition = $registration->competition;
    $isSubstitute = $member->member_role === \App\Enums\MemberRole::Substitute;
    $isClash = $competition->slug === 'plai-clash';
    $isSonic = $competition->slug === 'plai-sonic';

    $availability = app(\App\Services\RegistrationAvailability::class)->forCompetition($competition);
    $editable = auth()->user()?->can('update', $registration) && $availability['available'];

    $targetScopes = $isSubstitute
        ? [\App\Enums\RequirementScope::Substitute]
        : [\App\Enums\RequirementScope::Participant, \App\Enums\RequirementScope::Member];

    $memberRequirements = $competition->requirements
        ->where('type', \App\Enums\RequirementType::Document)
        ->filter(fn ($req): bool => in_array($req->applies_to, $targetScopes, true))
        ->sortBy('sort_order');
@endphp

<div x-on:registration-documents-changed="$wire.$refresh()" @class(['collectiva-member-card', 'collectiva-member-card--substitute' => $isSubstitute])>
    <div class="collectiva-member-card-head">
        <div class="collectiva-member-title-wrap">
            <span @class(['collectiva-member-role-pill', $isSubstitute ? 'is-substitute' : 'is-member'])>
                @if ($isSubstitute)
                    Pemain Cadangan · Opsional
                @else
                    {{ $isClash ? 'Pemain Inti' : 'Anggota' }}
                @endif
            </span>
            <h3>{{ $member->full_name }}</h3>
        </div>
    </div>

    <dl class="collectiva-member-meta-grid">
        <div>
            <dt>NISN</dt>
            <dd>{{ $member->nisn ?: 'Belum diisi' }}</dd>
        </div>
        <div>
            <dt>Sekolah &amp; Jenjang</dt>
            <dd>{{ $member->school_name ?: 'Belum diisi' }}@if ($member->school_level) ({{ strtoupper($member->school_level->value) }})@endif</dd>
        </div>
        @if ($isClash)
            <div>
                <dt>User ID / Zone ID</dt>
                <dd>{{ $member->game_id ?: '—' }}@if ($member->game_server_id) ({{ $member->game_server_id }})@endif</dd>
            </div>
            <div>
                <dt>Nickname Mobile Legends</dt>
                <dd>{{ $member->game_nickname ?: 'Belum diisi' }}</dd>
            </div>
        @endif
        @if ($isSonic)
            <div class="col-span-full">
                <dt>Instrumen / Peran</dt>
                <dd>{{ ! empty($member->instrument_roles) ? implode(', ', $member->instrument_roles) : 'Belum diisi' }}</dd>
            </div>
        @endif
    </dl>

    @if ($memberRequirements->isNotEmpty())
        <div class="collectiva-member-docs">
            @foreach ($memberRequirements as $requirement)
                @include('filament.participant.resources.registration-resource.pages.partials.secure-uploader', [
                    'registration' => $registration,
                    'requirement' => $requirement,
                    'editable' => $editable,
                    'fixedMember' => $member,
                    'compact' => true,
                ])
            @endforeach
        </div>
    @endif
</div>
