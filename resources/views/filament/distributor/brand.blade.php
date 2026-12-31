@php
    $distributor = \App\Support\DistributorContext::current();
    $name = $distributor?->business_name ?? 'Bee2Bix Distributor';
    $logoPath = $distributor?->business_logo;
    $logoUrl = \App\Support\MediaStorage::url($logoPath) ?? asset('images/bee2bix-logo.png');
@endphp

<div style="display: flex; align-items: center; gap: 0.65rem; min-width: 0; max-width: 100%;">
    <img
        src="{{ $logoUrl }}"
        alt="{{ $name }}"
        style="height: 2.15rem; width: 2.15rem; flex-shrink: 0; border-radius: 0.5rem; object-fit: contain; background: #ffffff; border: 1px solid #e2e8f0; padding: 2px;"
    />
    <span
        title="{{ $name }}"
        style="font-family: 'Saira', ui-sans-serif, system-ui, sans-serif; font-weight: 800; font-size: 1rem; color: #142B3B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.2;"
    >
        {{ $name }}
    </span>
</div>
