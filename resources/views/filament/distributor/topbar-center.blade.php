@php
    $distributor = \App\Support\DistributorContext::current();
    $isSalesRep = \App\Support\DistributorContext::isSalesRep();
    $salesRep = \App\Support\DistributorContext::currentSalesRep();
    $name = $distributor?->business_name ?? 'Distributor Portal';
    $badgeText = $isSalesRep ? 'Sales Rep' : 'Distributor';
    $tooltip = $isSalesRep && $salesRep
        ? "{$name} — Sales Rep ({$salesRep->name})"
        : "{$name} — Distributor";
    $logoPath = $distributor?->business_logo;
    $logoUrl = \App\Support\MediaStorage::url($logoPath);
@endphp

<style>
    .fi-topbar {
        position: relative;
    }

    .bee-topbar-center {
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%);
        display: inline-flex;
        align-items: center;
        gap: 0.6rem;
        padding: 0.3rem 0.75rem 0.3rem 0.4rem;
        border-radius: 9999px;
        background-color: #F4F7F9;
        border: 1px solid #DCE5EA;
        max-width: calc(100vw - 260px);
        z-index: 10;
    }

    .bee-topbar-center-logo {
        height: 2rem;
        width: 2rem;
        flex-shrink: 0;
        border-radius: 9999px;
        object-fit: contain;
        background: #ffffff;
        border: 1px solid #dce5ea;
        padding: 2px;
    }

    .bee-topbar-center-initials {
        height: 2rem;
        width: 2rem;
        flex-shrink: 0;
        border-radius: 9999px;
        background: #142B3B;
        color: #F5B942;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-family: 'Saira', ui-sans-serif, system-ui, sans-serif;
        font-weight: 800;
        font-size: 0.78rem;
    }

    .bee-topbar-center-name {
        font-family: 'Saira', ui-sans-serif, system-ui, sans-serif;
        font-weight: 800;
        font-size: 0.98rem;
        color: #142B3B;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        line-height: 1.2;
    }

    .bee-topbar-center-badge {
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
        border-radius: 9999px;
        background-color: #F5B942;
        color: #0D1E2A;
        font-family: 'Saira', ui-sans-serif, system-ui, sans-serif;
        font-size: 0.68rem;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        padding: 0.16rem 0.58rem;
        line-height: 1.2;
    }

    @media (max-width: 639px) {
        .bee-topbar-center {
            max-width: calc(100vw - 170px);
            padding: 0.22rem 0.55rem 0.22rem 0.3rem;
            gap: 0.4rem;
        }
        .bee-topbar-center-badge {
            display: none;
        }
    }
</style>

<div class="bee-topbar-center" title="{{ $tooltip }}">
    @if ($logoUrl)
        <img src="{{ $logoUrl }}" alt="{{ $name }}" class="bee-topbar-center-logo" />
    @else
        <span class="bee-topbar-center-initials">{{ strtoupper(mb_substr($name, 0, 2)) }}</span>
    @endif

    <span class="bee-topbar-center-name">{{ $name }}</span>
    <span class="bee-topbar-center-badge">{{ $badgeText }}</span>
</div>
