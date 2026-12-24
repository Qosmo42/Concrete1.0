@php
    $registration = $getRecord()->fresh(['competition', 'members']);
    $competition = $registration->competition;
    $leader = $registration->members->firstWhere('member_role', \App\Enums\MemberRole::Leader);
    $mainCount = $registration->members->whereIn('member_role', [\App\Enums\MemberRole::Leader, \App\Enums\MemberRole::Member])->count();
    $subCount = $registration->members->where('member_role', \App\Enums\MemberRole::Substitute)->count();
    $minMembers = $competition->minimum_members;
    $maxMembers = $competition->maximum_members;
    $subLimit = $competition->substitute_limit;
    $isClash = $competition->slug === 'plai-clash';
    $isSonic = $competition->slug === 'plai-sonic';
@endphp

<div class="collectiva-roster-overview">
    <div class="collectiva-roster-stats">
        <div class="collectiva-roster-stat-card">
            <span class="collectiva-roster-stat-label">{{ $isClash ? 'Pemain inti (termasuk ketua)' : 'Jumlah peserta utama' }}</span>
            <strong class="collectiva-roster-stat-value">{{ $mainCount }} / {{ $maxMembers ?? '—' }}</strong>
            @if ($minMembers)
                <small>Ketentuan: {{ $minMembers === $maxMembers ? $minMembers.' peserta' : $minMembers.'–'.$maxMembers.' peserta' }}</small>
            @endif
        </div>

        @if ($subLimit)
            <div class="collectiva-roster-stat-card">
                <span class="collectiva-roster-stat-label">Pemain cadangan</span>
                <strong class="collectiva-roster-stat-value">{{ $subCount }} / {{ $subLimit }}</strong>
                <small>{{ $competition->substitutes_required ? 'Wajib didaftarkan' : 'Opsional sesuai kebutuhan tim' }}</small>
            </div>
        @endif
    </div>

    @if ($leader)
        <div class="collectiva-leader-summary-card">
            <div class="collectiva-leader-summary-top">
                <div>
                    <span class="collectiva-member-role-pill is-leader">Ketua Tim · #1</span>
                    <h3>{{ $leader->full_name }}</h3>
                </div>
                <button type="button" class="collectiva-step-jump-btn" x-on:click="goToStep(getSteps()[0])">
                    Ubah di Identitas
                </button>
            </div>
            <dl class="collectiva-leader-summary-facts">
                <div>
                    <dt>NISN</dt>
                    <dd>{{ $leader->nisn ?: 'Belum diisi' }}</dd>
                </div>
                <div>
                    <dt>Sekolah</dt>
                    <dd>{{ $leader->school_name ?: 'Belum diisi' }}@if($leader->school_level) ({{ strtoupper($leader->school_level->value) }})@endif</dd>
                </div>
                @if ($isClash)
                    <div>
                        <dt>Mobile Legends</dt>
                        <dd>{{ $leader->game_nickname ?: '—' }}@if($leader->game_id) · {{ $leader->game_id }}@if($leader->game_server_id) ({{ $leader->game_server_id }})@endif @endif</dd>
                    </div>
                @endif
                @if ($isSonic && ! empty($leader->instrument_roles))
                    <div>
                        <dt>Instrumen / Peran</dt>
                        <dd>{{ implode(', ', $leader->instrument_roles) }}</dd>
                    </div>
                @endif
            </dl>
        </div>
    @endif
</div>
