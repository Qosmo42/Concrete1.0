@php
    $formatLabel = \App\Support\DocumentStatusLabel::formats($requirement->allowed_mime_types);
    $maxSizeLabel = \App\Support\DocumentStatusLabel::maxSize($requirement->maximum_file_size_kb);
    $fixedMember = $fixedMember ?? null;
    $eligibleMembers = $eligibleMembers ?? collect();
    $compact = $compact ?? false;
    $hideHeader = $hideHeader ?? false;

    $existingDocuments = $registration->documents->filter(function ($document) use ($requirement, $fixedMember): bool {
        if ($document->competition_requirement_id !== $requirement->id || $document->upload_status === 'removed') {
            return false;
        }
        if ($fixedMember !== null) {
            return $document->registration_member_id === $fixedMember->id;
        }
        if ($requirement->applies_to === \App\Enums\RequirementScope::Registration) {
            return $document->registration_member_id === null;
        }

        return true;
    });

    $canRenderUploader = $editable && (
        $fixedMember !== null
        || $requirement->applies_to === \App\Enums\RequirementScope::Registration
        || $eligibleMembers->isNotEmpty()
    );
    $hasExistingForContext = $fixedMember !== null
        ? $existingDocuments->isNotEmpty()
        : ($requirement->applies_to === \App\Enums\RequirementScope::Registration && $existingDocuments->isNotEmpty());
@endphp

<div @class(['collectiva-upload-card', 'collectiva-upload-card--compact' => $compact])>
    @if (! $hideHeader)
        <div class="collectiva-upload-head">
            <div class="collectiva-upload-title-row">
                <h4>{{ $requirement->name }}</h4>
                <span @class(['collectiva-req-pill', $requirement->is_required ? 'is-required' : 'is-optional'])>
                    {{ $requirement->is_required ? 'Wajib' : 'Opsional' }}
                </span>
            </div>
            @if ($requirement->group_key && $requirement->group_key !== 'hackathon_integrity')
                <p class="collectiva-upload-meta">Opsi {{ $requirement->group_option }} · {{ $requirement->group_part }}</p>
            @endif
            @if ($requirement->description && ! $compact)
                <p class="collectiva-upload-desc">{{ $requirement->description }}</p>
            @endif
            <p class="collectiva-upload-meta">
                <span>{{ $formatLabel }}</span>
                @if ($maxSizeLabel)
                    <span aria-hidden="true">·</span>
                    <span>{{ $maxSizeLabel }}</span>
                @endif
            </p>
        </div>
    @endif

    @if ($existingDocuments->isNotEmpty())
        <div class="collectiva-doc-list">
            @foreach ($existingDocuments as $document)
                <div class="collectiva-doc-item">
                    <div class="collectiva-doc-item-main">
                        <span class="collectiva-doc-file-icon" aria-hidden="true">
                            <x-filament::icon icon="heroicon-o-document-text" />
                        </span>
                        <div class="collectiva-doc-file-info">
                            <strong title="{{ $document->original_filename }}">{{ $document->original_filename }}</strong>
                            @if ($fixedMember === null && $document->member)
                                <span class="collectiva-doc-owner">{{ $document->member->full_name }}</span>
                            @endif
                        </div>
                    </div>
                    <div class="collectiva-doc-badges">
                        <x-filament::badge color="gray">{{ $document->upload_status === 'uploaded' ? 'Terunggah' : 'Belum tersedia' }}</x-filament::badge>
                        <x-filament::badge :color="\App\Support\DocumentStatusLabel::securityBadgeColor($document->security_status)">
                            {{ \App\Support\DocumentStatusLabel::security($document->security_status) }}
                        </x-filament::badge>
                        <x-filament::badge :color="\App\Support\DocumentStatusLabel::reviewBadgeColor($document->review_status)">
                            {{ \App\Support\DocumentStatusLabel::review($document->review_status) }}
                        </x-filament::badge>
                    </div>
                    @if (filled($document->review_notes))
                        <p class="collectiva-doc-review-note">Catatan panitia: {{ $document->review_notes }}</p>
                    @endif
                    <div class="collectiva-doc-actions">
                        @if ($document->security_status === 'clean' && $document->upload_status === 'uploaded')
                            <a class="collectiva-doc-link" href="{{ route('participant.registrations.documents.preview', [$registration, $document]) }}" target="_blank" rel="noopener">
                                <x-filament::icon icon="heroicon-o-eye" aria-hidden="true" />
                                <span>Pratinjau</span>
                            </a>
                            <a class="collectiva-doc-link" href="{{ route('participant.registrations.documents.download', [$registration, $document]) }}">
                                <x-filament::icon icon="heroicon-o-arrow-down-tray" aria-hidden="true" />
                                <span>Unduh</span>
                            </a>
                        @endif
                        @if ($editable)
                            <button type="button" data-document-delete="{{ route('participant.registrations.documents.destroy', [$registration, $document]) }}" class="collectiva-doc-delete">
                                Hapus
                            </button>
                        @endif
                    </div>
                </div>
            @endforeach
        </div>
    @endif

    @if ($canRenderUploader)
        <div
            @if ($hasExistingForContext) x-data="{ showReplace: false }" @endif
            wire:key="upload-area-{{ $requirement->id }}-{{ $fixedMember?->id ?? 'reg' }}-{{ (int) $hasExistingForContext }}"
            class="collectiva-upload-action-area"
        >
            @if ($hasExistingForContext)
                <button type="button" class="collectiva-replace-toggle" x-on:click="showReplace = ! showReplace" x-text="showReplace ? 'Tutup unggah ulang' : 'Ganti berkas'"></button>
            @endif

            <div
                wire:ignore
                wire:key="uploader-{{ $registration->id }}-{{ $requirement->id }}-{{ $fixedMember?->id ?? 'reg' }}"
                @if ($hasExistingForContext) x-show="showReplace" x-cloak @endif
                class="collectiva-upload-form"
                data-collectiva-upload
                data-registration-id="{{ $registration->id }}"
                data-requirement-id="{{ $requirement->id }}"
                data-max-bytes="{{ (int) $requirement->maximum_file_size_kb * 1024 }}"
                @if ($fixedMember !== null) data-member-id="{{ $fixedMember->id }}" @endif
            >
                @if ($fixedMember === null && $requirement->applies_to !== \App\Enums\RequirementScope::Registration)
                    <label class="collectiva-upload-select-label">
                        <span>Untuk peserta</span>
                        <select name="memberId" aria-required="true">
                            <option value="">Pilih peserta</option>
                            @foreach ($eligibleMembers as $member)
                                <option value="{{ $member->id }}">
                                    {{ $member->full_name }} — {{ match ($member->member_role) {
                                        \App\Enums\MemberRole::Leader => 'Ketua tim',
                                        \App\Enums\MemberRole::Member => 'Anggota',
                                        \App\Enums\MemberRole::Substitute => 'Cadangan',
                                        \App\Enums\MemberRole::Advisor => 'Guru pendamping',
                                    } }}
                                </option>
                            @endforeach
                        </select>
                    </label>
                @endif

                <div class="collectiva-dropzone" data-dropzone>
                    <input
                        name="file"
                        aria-required="true"
                        type="file"
                        accept="{{ implode(',', $requirement->allowed_mime_types ?? []) }}"
                        class="collectiva-dropzone-input"
                        aria-label="Pilih berkas untuk {{ $requirement->name }}"
                    />
                    <span class="collectiva-dropzone-icon" aria-hidden="true">
                        <x-filament::icon icon="heroicon-o-cloud-arrow-up" />
                    </span>
                    <div class="collectiva-dropzone-copy">
                        <strong>Klik untuk pilih berkas</strong>
                        <span>atau seret dan lepas di sini · {{ $formatLabel }}@if ($maxSizeLabel) ({{ $maxSizeLabel }})@endif</span>
                    </div>
                </div>

                <div class="collectiva-selected-file" data-selected-file hidden>
                    <span class="collectiva-selected-file-icon" aria-hidden="true">
                        <x-filament::icon icon="heroicon-o-paper-clip" />
                    </span>
                    <span class="collectiva-selected-name" data-selected-name></span>
                    <span class="collectiva-selected-size" data-selected-size></span>
                </div>

                <div class="collectiva-upload-progress" data-progress-wrap hidden>
                    <progress max="100" value="0" aria-label="Kemajuan unggah {{ $requirement->name }}"></progress>
                    <span class="collectiva-upload-percent" data-upload-percent>0%</span>
                </div>

                <p class="collectiva-upload-message" data-upload-message role="status" aria-live="polite"></p>

                <div class="collectiva-document-actions">
                    <button type="button" data-upload-submit class="collectiva-upload-submit">Unggah berkas</button>
                    <button type="button" data-upload-cancel class="collectiva-upload-cancel" hidden>Batalkan</button>
                </div>
            </div>
        </div>
    @endif
</div>
