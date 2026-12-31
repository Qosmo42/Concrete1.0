<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>GRN Invoice — {{ $grn->grn_invoice_no }}</title>
    <style>
        @page {
            margin: 14mm 14mm 40mm 14mm;
        }
        * {
            box-sizing: border-box;
        }
        body {
            font-family: DejaVu Sans, Helvetica, Arial, sans-serif;
            font-size: 11px;
            color: #142B3B;
            margin: 0;
            padding: 0;
            line-height: 1.45;
        }
        .accent-bar {
            height: 5px;
            background-color: #142B3B;
            border-bottom: 3px solid #F5B942;
            margin-bottom: 16px;
        }
        .header-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 16px;
        }
        .header-table td {
            vertical-align: top;
        }
        .dist-brand {
            width: 58%;
        }
        .dist-logo-cell {
            width: 58px;
            padding-right: 10px;
            vertical-align: top;
        }
        .dist-logo {
            width: 52px;
            height: 52px;
            object-fit: contain;
            border: 1px solid #dce5ea;
            border-radius: 6px;
            padding: 3px;
            background: #ffffff;
        }
        .dist-name {
            font-size: 17px;
            font-weight: bold;
            color: #142B3B;
            margin: 0 0 3px 0;
        }
        .dist-meta {
            font-size: 10px;
            color: #475569;
            line-height: 1.45;
        }
        .doc-meta {
            width: 42%;
            text-align: right;
        }
        .doc-badge {
            display: inline-block;
            background-color: #F5B942;
            color: #0D1E2A;
            font-size: 10px;
            font-weight: bold;
            letter-spacing: 0.6px;
            padding: 4px 10px;
            border-radius: 4px;
            text-transform: uppercase;
            margin-bottom: 6px;
        }
        .doc-title {
            font-size: 15px;
            font-weight: bold;
            color: #142B3B;
            margin: 0 0 4px 0;
        }
        .doc-details {
            font-size: 10px;
            color: #334155;
            line-height: 1.55;
        }
        .info-box {
            width: 100%;
            border-collapse: collapse;
            background-color: #F4F7F9;
            border: 1px solid #DCE5EA;
            border-radius: 6px;
            margin-bottom: 16px;
        }
        .info-box td {
            width: 50%;
            padding: 10px 12px;
            vertical-align: top;
        }
        .info-heading {
            font-size: 9px;
            font-weight: bold;
            text-transform: uppercase;
            letter-spacing: 0.6px;
            color: #64748b;
            margin-bottom: 4px;
        }
        .info-primary {
            font-size: 12px;
            font-weight: bold;
            color: #142B3B;
            margin-bottom: 2px;
        }
        .items-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 16px;
        }
        .items-table th {
            background-color: #142B3B;
            color: #ffffff;
            font-size: 9.5px;
            font-weight: bold;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            padding: 8px 7px;
            text-align: left;
            border: 1px solid #142B3B;
        }
        .items-table td {
            padding: 8px 7px;
            border-bottom: 1px solid #e2e8f0;
            font-size: 10.5px;
            vertical-align: top;
        }
        .items-table tr:nth-child(even) td {
            background-color: #f8fafc;
        }
        .text-right {
            text-align: right !important;
        }
        .text-center {
            text-align: center !important;
        }
        .prod-sub {
            font-size: 9px;
            color: #64748b;
            margin-top: 2px;
        }
        .qty-pill {
            display: inline-block;
            background-color: #ecfdf5;
            color: #047857;
            border: 1px solid #a7f3d0;
            font-weight: bold;
            padding: 2px 7px;
            border-radius: 4px;
            font-size: 10px;
        }
        .summary-wrap {
            width: 100%;
            border-collapse: collapse;
            margin-top: 4px;
        }
        .summary-wrap td {
            vertical-align: top;
        }
        .notes-box {
            width: 56%;
            padding-right: 16px;
            font-size: 10px;
            color: #475569;
        }
        .totals-box {
            width: 44%;
        }
        .totals-table {
            width: 100%;
            border-collapse: collapse;
        }
        .totals-table td {
            padding: 5px 8px;
            font-size: 10.5px;
            border-bottom: 1px solid #e2e8f0;
        }
        .totals-grand td {
            background-color: #142B3B;
            color: #ffffff;
            font-size: 12.5px;
            font-weight: bold;
            padding: 8px 10px;
            border-bottom: none;
        }
        .totals-grand td.grand-amt {
            color: #F5B942;
        }
        .signatures {
            position: fixed;
            bottom: -14mm;
            left: 0;
            right: 0;
            width: 100%;
            border-collapse: collapse;
        }
        .signatures td {
            width: 33.33%;
            text-align: center;
            padding: 0 12px;
            font-size: 9.5px;
            color: #64748b;
        }
        .sig-line {
            border-top: 1px solid #94a3b8;
            padding-top: 5px;
        }
        .pdf-footer {
            position: fixed;
            bottom: -31mm;
            left: 0;
            right: 0;
            height: 12mm;
            border-top: 1px solid #DCE5EA;
            padding-top: 5px;
        }
        .pdf-footer-table {
            width: 100%;
            border-collapse: collapse;
        }
        .pdf-footer-table td {
            vertical-align: middle;
        }
        .bee-logo {
            height: 20px;
            width: auto;
            vertical-align: middle;
        }
        .footer-copy {
            font-size: 9px;
            color: #64748b;
            text-align: right;
        }
    </style>
</head>
<body>
    <div class="pdf-footer">
        <table class="pdf-footer-table">
            <tr>
                <td style="width: 45%;">
                    @if ($bee2bixLogoDataUri)
                        <img src="{{ $bee2bixLogoDataUri }}" alt="Bee2Bix" class="bee-logo">
                    @else
                        <strong style="color:#142B3B; font-size:10px;">Bee2Bix</strong>
                    @endif
                </td>
                <td class="footer-copy" style="width: 55%;">
                    &copy; {{ date('Y') }} Bee2Bix. All rights reserved.
                </td>
            </tr>
        </table>
    </div>

    <div class="accent-bar"></div>

    <table class="header-table">
        <tr>
            <td class="dist-brand">
                <table style="border-collapse: collapse;">
                    <tr>
                        @if ($distributorLogoDataUri)
                            <td class="dist-logo-cell">
                                <img src="{{ $distributorLogoDataUri }}" alt="{{ $distributor->business_name }}" class="dist-logo">
                            </td>
                        @endif
                        <td>
                            <div class="dist-name">{{ $distributor->business_name }}</div>
                            <div class="dist-meta">
                                {{ $distributor->location_address }}<br>
                                Tel: {{ $distributor->business_contact }} &bull; {{ $distributor->business_email }}
                            </div>
                        </td>
                    </tr>
                </table>
            </td>
            <td class="doc-meta">
                <div class="doc-badge">Goods Received Note</div>
                <div class="doc-title">{{ $grn->grn_invoice_no }}</div>
                <div class="doc-details">
                    <strong>Source:</strong>
                    @if ($grn->type === \App\Models\Grn::TYPE_PURCHASE_ORDER)
                        PO ({{ $grn->purchase_invoice_no }})
                    @else
                        Direct GRN
                    @endif
                    <br>
                    <strong>Received Date:</strong> {{ $grn->received_date?->format('M d, Y') }}<br>
                    <strong>Printed On:</strong> {{ now()->format('M d, Y h:i A') }}
                </div>
            </td>
        </tr>
    </table>

    <table class="info-box">
        <tr>
            <td>
                <div class="info-heading">Supplier Details</div>
                <div class="info-primary">{{ $grn->supplier?->name ?? '—' }}</div>
                <div style="font-size: 10px; color: #475569;">
                    @if ($grn->supplier?->contact_person)
                        Contact: {{ $grn->supplier->contact_person }}<br>
                    @endif
                    @if ($grn->supplier?->phone)
                        Phone: {{ $grn->supplier->phone }}<br>
                    @endif
                    @if ($grn->supplier?->email)
                        Email: {{ $grn->supplier->email }}<br>
                    @endif
                    @if ($grn->supplier?->address)
                        {{ $grn->supplier->address }}
                    @endif
                </div>
            </td>
            <td>
                <div class="info-heading">Receipt &amp; Reference Summary</div>
                <div style="font-size: 10px; color: #334155; line-height: 1.65;">
                    <strong>GRN Invoice No:</strong> {{ $grn->grn_invoice_no }}<br>
                    <strong>PO Reference:</strong> {{ $grn->type === \App\Models\Grn::TYPE_PURCHASE_ORDER ? ($grn->purchase_invoice_no ?: '—') : 'Direct GRN (No PO)' }}<br>
                    <strong>Total Line Items:</strong> {{ $grn->items->count() }}<br>
                    <strong>Recorded By:</strong> {{ $grn->creator?->name ?? $distributor->owner_name }}
                </div>
            </td>
        </tr>
    </table>

    @php
        $totalUnitsCount = 0;
    @endphp

    <table class="items-table">
        <thead>
            <tr>
                <th style="width: 5%;">#</th>
                <th style="width: 31%;">Product</th>
                <th style="width: 11%;">Size / Dim.</th>
                <th style="width: 15%;">Pack Breakdown</th>
                <th class="text-center" style="width: 10%;">Total Items</th>
                <th class="text-right" style="width: 13%;">Item Cost (LKR)</th>
                <th class="text-right" style="width: 15%;">Total Price (LKR)</th>
            </tr>
        </thead>
        <tbody>
            @foreach ($grn->items as $idx => $item)
                @php
                    $totalUnitsCount += (float) $item->quantity;
                    $fmtQty = fn ($val) => rtrim(rtrim(number_format((float) $val, 2, '.', ''), '0'), '.');
                    $packLabel = \App\Support\Bee2BixConstants::PACKAGING_TYPES[$item->packaging_type ?? 'unit'] ?? ucfirst((string) ($item->packaging_type ?? 'unit'));
                    $packText = ($item->packaging_type ?? 'unit') === 'unit'
                        ? $fmtQty($item->quantity) . ' Unit(s)'
                        : $fmtQty($item->pack_quantity) . ' ' . $packLabel . ' x ' . $fmtQty($item->items_per_pack);
                    $sizeDim = trim(($item->product_size ?? '') . ' ' . ($item->measurement_label ?? ''));
                    $codes = implode(' | ', array_filter([
                        $item->product_code ? 'Code: ' . $item->product_code : null,
                        $item->barcode ? 'Barcode: ' . $item->barcode : null,
                    ]));
                @endphp
                <tr>
                    <td>{{ $idx + 1 }}</td>
                    <td>
                        <strong>{{ $item->product_name }}</strong>
                        @if ($codes)
                            <div class="prod-sub">{{ $codes }}</div>
                        @endif
                        @if ($item->expiry_date)
                            <div class="prod-sub">Exp: {{ $item->expiry_date->format('M d, Y') }}</div>
                        @endif
                    </td>
                    <td>{{ $sizeDim ?: '—' }}</td>
                    <td>{{ $packText }}</td>
                    <td class="text-center">
                        <span class="qty-pill">{{ $fmtQty($item->quantity) }}</span>
                    </td>
                    <td class="text-right">{{ number_format((float) $item->unit_price, 2) }}</td>
                    <td class="text-right"><strong>{{ number_format((float) $item->total_price, 2) }}</strong></td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <table class="summary-wrap">
        <tr>
            <td class="notes-box">
                @if (filled($grn->notes))
                    <div class="info-heading">Remarks / Notes</div>
                    <div>{{ $grn->notes }}</div>
                @endif
            </td>
            <td class="totals-box">
                <table class="totals-table">
                    <tr>
                        <td>Total Units Received</td>
                        <td class="text-right"><strong>{{ rtrim(rtrim(number_format($totalUnitsCount, 2, '.', ''), '0'), '.') }}</strong></td>
                    </tr>
                    <tr class="totals-grand">
                        <td>Grand Total</td>
                        <td class="text-right grand-amt">LKR {{ number_format((float) $grn->total_amount, 2) }}</td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>

    <table class="signatures">
        <tr>
            <td><div class="sig-line">Received By (Warehouse)</div></td>
            <td><div class="sig-line">Checked By (Supervisor)</div></td>
            <td><div class="sig-line">Supplier / Driver Signature</div></td>
        </tr>
    </table>
</body>
</html>
