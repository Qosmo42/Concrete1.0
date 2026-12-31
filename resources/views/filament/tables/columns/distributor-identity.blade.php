@php
    $record = $getRecord();
    $logoUrl = \App\Support\MediaStorage::url($record->business_logo)
        ?? asset('images/bee2bix-logo.png');
@endphp

<div style="display: flex; align-items: center; gap: 0.75rem; padding: 0.25rem 0;">
    <img
        src="{{ $logoUrl }}"
        alt="{{ $record->business_name }} logo"
        style="height: 2.5rem; width: 2.5rem; flex-shrink: 0; border-radius: 9999px; border: 1px solid #e2e8f0; background-color: #ffffff; object-fit: contain; padding: 2px;"
    />
    <div style="min-width: 0; line-height: 1.3;">
        <div style="font-weight: 600; color: #142B3B; font-size: 0.875rem;">
            {{ $record->business_name }}
        </div>
        <div style="margin-top: 2px; font-size: 0.75rem; color: #64748b;">
            {{ $record->resolved_industry }}
        </div>
    </div>
</div>
