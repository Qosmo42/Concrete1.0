@php
    $record = $getRecord();
    $logoUrl = \App\Support\MediaStorage::url($record->logo);
@endphp

<div style="display: flex; align-items: center; gap: 0.75rem; padding: 0.25rem 0;">
    @if ($logoUrl)
        <img
            src="{{ $logoUrl }}"
            alt="{{ $record->name }} logo"
            style="height: 2.4rem; width: 2.4rem; flex-shrink: 0; border-radius: 9999px; border: 1px solid #e2e8f0; background-color: #ffffff; object-fit: contain; padding: 2px;"
        />
    @else
        <div style="height: 2.4rem; width: 2.4rem; flex-shrink: 0; border-radius: 9999px; background-color: #142B3B; color: #F5B942; display: flex; align-items: center; justify-content: center; font-family: 'Saira', sans-serif; font-weight: 800; font-size: 0.85rem;">
            {{ strtoupper(mb_substr($record->name, 0, 2)) }}
        </div>
    @endif
    <div style="min-width: 0; line-height: 1.3;">
        <div style="font-weight: 600; color: #142B3B; font-size: 0.875rem;">
            {{ $record->name }}
        </div>
        @if (filled($record->contact_person))
            <div style="margin-top: 2px; font-size: 0.75rem; color: #64748b;">
                {{ $record->contact_person }}
            </div>
        @endif
    </div>
</div>
