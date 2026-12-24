@php
    $registration = $registration ?? $this->registration();
    $inWizard = $inWizard ?? false;
    $availability = app(\App\Services\RegistrationAvailability::class)->forCompetition($registration->competition);
    $editable = auth()->user()?->can('update', $registration) && $availability['available'];
    $allRequirements = $registration->competition->requirements
        ->where('type', \App\Enums\RequirementType::Document)
        ->sortBy('sort_order');

    $requirements = $inWizard
        ? $allRequirements->filter(function ($req) use ($registration): bool {
            if ($req->applies_to !== \App\Enums\RequirementScope::Registration) {
                return false;
            }
            if ($registration->competition->event?->year === 2027
                && $registration->competition->slug === 'plai-sonic'
                && $req->name === 'Video Audisi Band') {
                return false;
            }

            return true;
        })
        : $allRequirements;

    [$integrityDocuments, $standalone] = $requirements->partition(fn ($req) =>
        $req->group_key === 'hackathon_integrity' && $req->applies_to === \App\Enums\RequirementScope::Registration
    );
@endphp

<div class="collectiva-documents-stack" @if (! $inWizard) x-on:registration-documents-changed="$wire.$refresh()" @endif>
    @if (! $inWizard)
        <x-filament::section :compact="true" class="collectiva-docs-intro-card">
            <div class="collectiva-docs-intro-inner">
                <div>
                    <h2>Unggah dokumen aman</h2>
                    <p>Berkas tersimpan privat dan dipindai otomatis sebelum dapat digunakan panitia. Status keamanan terpisah dari status peninjauan panitia.</p>
                </div>
                <div class="collectiva-docs-intro-meta">
                    <span>No. Pendaftaran</span>
                    <strong>{{ $registration->registration_code }}</strong>
                    <a class="collectiva-information-link" href="{{ \App\Filament\Participant\Resources\RegistrationResource::getUrl('view', ['record' => $registration]) }}">← Kembali ke detail pendaftaran</a>
                </div>
            </div>
            @if (! $editable)
                <p class="collectiva-inline-alert" role="status">{{ $availability['available'] ? 'Perubahan dokumen tidak tersedia pada status pendaftaran ini.' : 'Unggah belum tersedia saat ini. Periksa kembali halaman ini untuk pembaruan dari panitia.' }}</p>
            @endif
        </x-filament::section>
    @elseif (! $editable)
        <div class="collectiva-inline-alert" role="status">
            {{ $availability['available'] ? 'Perubahan dokumen tidak tersedia pada status pendaftaran ini.' : 'Unggah belum tersedia saat ini. Periksa kembali halaman ini untuk pembaruan dari panitia.' }}
        </div>
    @endif

    @foreach ($standalone as $requirement)
        @php
            $allowedRoles = match ($requirement->applies_to) {
                \App\Enums\RequirementScope::Member, \App\Enums\RequirementScope::Participant => [\App\Enums\MemberRole::Leader, \App\Enums\MemberRole::Member],
                \App\Enums\RequirementScope::Advisor => [\App\Enums\MemberRole::Advisor],
                \App\Enums\RequirementScope::Substitute => [\App\Enums\MemberRole::Substitute],
                default => [],
            };
            $eligibleMembers = $registration->members->filter(fn ($member) => in_array($member->member_role, $allowedRoles, true));
            $existingDocuments = $registration->documents->filter(fn ($document) => $document->competition_requirement_id === $requirement->id && $document->upload_status !== 'removed');
        @endphp

        <x-filament::section :compact="true" class="collectiva-doc-section">
            @if (! $inWizard && $requirement->applies_to !== \App\Enums\RequirementScope::Registration && $eligibleMembers->isNotEmpty())
                <div class="collectiva-member-completeness-chips" aria-label="Kelengkapan {{ $requirement->name }}">
                    @foreach ($eligibleMembers as $member)
                        @php
                            $complete = $existingDocuments->contains(fn ($document) => $document->registration_member_id === $member->id && $document->upload_status === 'uploaded' && $document->security_status === 'clean');
                        @endphp
                        <span @class(['collectiva-completeness-chip', $complete ? 'is-done' : 'is-pending'])>
                            {{ $complete ? '✓' : '○' }} {{ $member->full_name }}
                        </span>
                    @endforeach
                </div>
            @endif

            @include('filament.participant.resources.registration-resource.pages.partials.secure-uploader', [
                'registration' => $registration,
                'requirement' => $requirement,
                'editable' => $editable,
                'fixedMember' => null,
                'eligibleMembers' => $eligibleMembers,
                'compact' => false,
            ])
        </x-filament::section>
    @endforeach

    @if ($integrityDocuments->isNotEmpty())
        @php
            $options = $integrityDocuments->groupBy('group_option');
            $defaultOption = $options->keys()->first(function ($optionKey) use ($options, $registration): bool {
                return $options[$optionKey]->contains(fn ($req): bool => $registration->documents->contains(
                    fn ($doc): bool => $doc->competition_requirement_id === $req->id && $doc->upload_status === 'uploaded'
                ));
            }) ?? $options->keys()->first();
        @endphp
        <x-filament::section :compact="true" class="collectiva-doc-section collectiva-doc-group-section">
            <div x-data="{ activeOption: @js((string) $defaultOption) }" class="collectiva-doc-group">
                <div class="collectiva-doc-group-head">
                    <div>
                        <div class="collectiva-upload-title-row">
                            <h4>Dokumen Integritas &amp; AI Usage Log</h4>
                            <span class="collectiva-req-pill is-required">Pilih salah satu opsi</span>
                        </div>
                        <p class="collectiva-upload-desc">Gunakan dokumen gabungan atau unggah Pakta Integritas dan AI Usage Log secara terpisah.</p>
                    </div>
                    <div class="collectiva-segmented-tabs" role="tablist" aria-label="Opsi dokumen integritas">
                        @foreach ($options as $optionKey => $optionRequirements)
                            @php
                                $optionLabel = match ($optionKey) {
                                    'combined' => 'Gabungan (1 PDF)',
                                    'separate' => 'Terpisah (2 PDF)',
                                    default => 'Opsi '.ucfirst((string) $optionKey),
                                };
                            @endphp
                            <button
                                type="button"
                                role="tab"
                                x-bind:aria-selected="(activeOption === @js((string) $optionKey)).toString()"
                                x-bind:class="{ 'is-active': activeOption === @js((string) $optionKey) }"
                                x-on:click="activeOption = @js((string) $optionKey)"
                                class="collectiva-segmented-tab"
                            >
                                {{ $optionLabel }}
                            </button>
                        @endforeach
                    </div>
                </div>

                @foreach ($options as $optionKey => $optionRequirements)
                    <div x-show="activeOption === @js((string) $optionKey)" x-cloak class="collectiva-doc-group-panel">
                        @foreach ($optionRequirements as $requirement)
                            @include('filament.participant.resources.registration-resource.pages.partials.secure-uploader', [
                                'registration' => $registration,
                                'requirement' => $requirement,
                                'editable' => $editable,
                                'fixedMember' => null,
                                'eligibleMembers' => collect(),
                                'compact' => false,
                            ])
                        @endforeach
                    </div>
                @endforeach
            </div>
        </x-filament::section>
    @endif

    @if ($requirements->isEmpty() && ! ($inWizard && $registration->competition->event?->year === 2027 && $registration->competition->slug === 'plai-sonic'))
        <x-filament::section :compact="true">
            <p class="collectiva-inline-muted-note">Tidak ada dokumen tingkat tim tambahan yang perlu diunggah pada langkah ini. Lanjutkan pemeriksaan kelengkapan di bawah.</p>
        </x-filament::section>
    @endif
</div>
