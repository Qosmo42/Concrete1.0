@php
    $record = $getRecord();
    $isPo = $record->type === \App\Models\Grn::TYPE_PURCHASE_ORDER;
@endphp

<div style="display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; padding: 0.2rem 0;">
    @if ($isPo)
        <span style="font-weight: 600; color: #142B3B; font-size: 0.84rem;">
            {{ $record->purchase_invoice_no ?: '—' }}
        </span>
        <span style="display: inline-flex; align-items: center; border-radius: 0.375rem; background-color: #eff6ff; color: #1E3F56; border: 1px solid #bfdbfe; padding: 0.1rem 0.45rem; font-size: 0.7rem; font-weight: 600;">
            PO GRN
        </span>
    @else
        <span style="display: inline-flex; align-items: center; border-radius: 0.375rem; background-color: #fffbeb; color: #b45309; border: 1px solid #fde68a; padding: 0.15rem 0.55rem; font-size: 0.74rem; font-weight: 600;">
            Direct GRN
        </span>
    @endif
</div>
