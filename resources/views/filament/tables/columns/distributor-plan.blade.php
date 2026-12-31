@php
    $record = $getRecord();
    $plan = $record->subscription_plan ?: 'Starter';
    $subStatus = $record->subscription_status ?: 'active';
    $expiresText = $record->subscription_expires_at
        ? 'Until ' . $record->subscription_expires_at->format('M d, Y')
        : 'No expiry set';

    $statusStyles = match ($subStatus) {
        'active' => 'background-color: #ecfdf5; color: #047857; border: 1px solid #a7f3d0;',
        'trial' => 'background-color: #fffbeb; color: #b45309; border: 1px solid #fde68a;',
        default => 'background-color: #fff1f2; color: #be123c; border: 1px solid #fecdd3;',
    };
@endphp

<div style="padding: 0.25rem 0; line-height: 1.3;">
    <div style="display: flex; align-items: center; gap: 0.375rem; flex-wrap: wrap;">
        <span style="display: inline-flex; align-items: center; border-radius: 0.375rem; background-color: #eff6ff; color: #1E3F56; border: 1px solid #bfdbfe; padding: 0.125rem 0.5rem; font-size: 0.75rem; font-weight: 600;">
            {{ $plan }}
        </span>
        <span style="display: inline-flex; align-items: center; border-radius: 0.375rem; padding: 0.125rem 0.5rem; font-size: 0.72rem; font-weight: 600; {{ $statusStyles }}">
            {{ ucfirst($subStatus) }}
        </span>
    </div>
    <div style="margin-top: 4px; font-size: 0.75rem; color: #64748b;">
        {{ $expiresText }}
    </div>
</div>
