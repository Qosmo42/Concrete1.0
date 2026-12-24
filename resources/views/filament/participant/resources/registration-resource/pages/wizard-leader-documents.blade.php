@php
    $registration = $getRecord()->fresh(['competition.requirements', 'members', 'documents']);
    $availability = app(\App\Services\RegistrationAvailability::class)->forCompetition($registration->competition);
    $editable = auth()->user()?->can('update', $registration) && $availability['available'];
    $leader = $registration->members->firstWhere('member_role', \App\Enums\MemberRole::Leader);
    $leaderRequirements = $registration->competition->requirements
        ->where('type', \App\Enums\RequirementType::Document)
        ->filter(fn ($req): bool => in_array($req->applies_to, [\App\Enums\RequirementScope::Participant, \App\Enums\RequirementScope::Member], true))
        ->sortBy('sort_order');
@endphp

@if ($leaderRequirements->isNotEmpty())
    <div class="collectiva-leader-docs-block">
        <div class="collectiva-leader-docs-head">
            <h3>Dokumen individu ketua tim</h3>
            <p>Unggah pas foto dan kartu pelajar ketua tim secara langsung. Dokumen tersimpan privat dan dipindai otomatis.</p>
        </div>

        @if ($leader)
            <div class="collectiva-contextual-docs-grid">
                @foreach ($leaderRequirements as $requirement)
                    @include('filament.participant.resources.registration-resource.pages.partials.secure-uploader', [
                        'registration' => $registration,
                        'requirement' => $requirement,
                        'editable' => $editable,
                        'fixedMember' => $leader,
                        'compact' => true,
                    ])
                @endforeach
            </div>
        @else
            <p class="collectiva-inline-muted-note">Simpan identitas ketua terlebih dahulu untuk mengunggah dokumen ketua tim.</p>
        @endif
    </div>
@endif
