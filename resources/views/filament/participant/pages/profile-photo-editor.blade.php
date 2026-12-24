@php
    $leader = $registration?->members->firstWhere('member_role', \App\Enums\MemberRole::Leader);
    $requirement = $registration?->competition->requirements->first(fn ($item) =>
        $item->name === 'Pas Foto Peserta' && $item->type === \App\Enums\RequirementType::Document
        && in_array($item->applies_to, [\App\Enums\RequirementScope::Participant, \App\Enums\RequirementScope::Member], true)
    );
    $editable = $leader && $requirement && auth()->user()->can('update', $registration)
        && app(\App\Services\RegistrationAvailability::class)->forCompetition($registration->competition)['available'];
@endphp

<section class="collectiva-profile-photo-editor" aria-label="Pas foto peserta">
    @include('filament.participant.pages.profile-avatar')
    <div class="collectiva-profile-photo-copy">
        <h3>Pas foto peserta</h3>
        <p>{{ $registration ? 'Foto ketua tim untuk '.$registration->competition->name.'.' : 'Pas foto tersedia setelah kamu memulai pendaftaran kompetisi.' }}</p>
        @if ($photoDocument && ! $photoUrl)
            <p role="status">{{ \App\Support\DocumentStatusLabel::security($photoDocument->security_status) }}</p>
        @endif

        @if ($editable)
            <div wire:ignore wire:key="profile-uploader-{{ $leader->id }}-{{ $photoDocument?->id ?? 'new' }}" data-collectiva-upload data-registration-id="{{ $registration->id }}" data-requirement-id="{{ $requirement->id }}"
                data-member-id="{{ $leader->id }}" data-max-bytes="{{ (int) $requirement->maximum_file_size_kb * 1024 }}">
                <div class="collectiva-profile-photo-picker">
                    <label class="collectiva-replace-toggle">
                        {{ $photoDocument ? 'Ganti foto' : 'Pilih foto' }}
                        <input type="file" name="file" accept="{{ implode(',', $requirement->allowed_mime_types ?? []) }}" aria-label="Pilih pas foto peserta" />
                    </label>
                    <small>{{ implode(' · ', array_filter([\App\Support\DocumentStatusLabel::formats($requirement->allowed_mime_types), \App\Support\DocumentStatusLabel::maxSize($requirement->maximum_file_size_kb)])) }}</small>
                </div>
                <div data-selected-file hidden>
                    <span data-selected-name></span>
                    <button type="button" data-upload-submit>Unggah foto</button>
                </div>
                <div class="collectiva-upload-progress" data-progress-wrap hidden>
                    <progress max="100" value="0" aria-label="Kemajuan unggah pas foto"></progress>
                    <span data-upload-percent>0%</span>
                </div>
                <button type="button" data-upload-cancel hidden>Batalkan unggahan</button>
                <p class="collectiva-upload-message" data-upload-message role="status"></p>
            </div>
        @endif
    </div>
</section>
