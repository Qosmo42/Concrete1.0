@php
    $distributorLogoUrl = \App\Support\MediaStorage::url($distributor->business_logo);
    $slipUrl = \App\Support\MediaStorage::url($payment->payment_slip);

    $refCode = $payment->payment_reference ?: ('SPAY-' . str_pad((string) $payment->id, 6, '0', STR_PAD_LEFT));
    $barcodeSvg = \App\Support\Code128Barcode::toSvg($refCode, 38, 1.35);

    $methodLabel = match ($payment->payment_method) {
        \App\Models\SupplierPayment::METHOD_BANK_TRANSFER => 'Bank Transfer / Deposit',
        \App\Models\SupplierPayment::METHOD_CHEQUE => 'Cheque',
        default => 'Cash Payment',
    };

    $grn = $payment->grn;
    $grnStatus = $grn?->payment_status ?: null;
    $grnStatusColor = match ($grnStatus) {
        \App\Models\Grn::PAYMENT_PAID => '#047857',
        \App\Models\Grn::PAYMENT_PARTIAL => '#b45309',
        default => '#be123c',
    };
    $grnStatusBg = match ($grnStatus) {
        \App\Models\Grn::PAYMENT_PAID => '#ecfdf5',
        \App\Models\Grn::PAYMENT_PARTIAL => '#fffbeb',
        default => '#fff1f2',
    };
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Supplier Payment Invoice {{ $refCode }} — {{ $distributor->business_name }}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Lexend:wght@400;500;600;700&family=Saira:wght@700;800&display=swap" rel="stylesheet">
    <style>
        * { box-sizing: border-box; }
        body {
            font-family: 'Lexend', ui-sans-serif, system-ui, sans-serif;
            color: #142B3B;
            background: #EAF0F3;
            margin: 0;
            padding: 24px 16px;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .actions {
            max-width: 840px;
            margin: 0 auto 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
        }
        .actions-left { font-size: 12px; color: #475569; font-weight: 500; }
        .actions-right { display: flex; gap: 8px; }
        .btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            background: #ffffff;
            color: #142B3B;
            border: 1px solid #cbd5e1;
            padding: 9px 16px;
            border-radius: 10px;
            font-family: 'Saira', sans-serif;
            font-weight: 700;
            cursor: pointer;
            text-decoration: none;
            font-size: 13px;
        }
        .btn-gold { background: #F5B942; color: #0D1E2A; border-color: #D99C24; }
        .btn-gold:hover { background: #F8CB6E; }

        .sheet {
            max-width: 840px;
            min-height: 1040px;
            margin: 0 auto;
            background: #ffffff;
            border: 1px solid #dce5ea;
            border-radius: 14px;
            overflow: hidden;
            box-shadow: 0 14px 36px -12px rgba(20, 43, 59, 0.16);
            display: flex;
            flex-direction: column;
        }
        .top-accent {
            height: 6px;
            background: #142B3B;
            border-bottom: 3px solid #F5B942;
            flex-shrink: 0;
        }
        .content {
            padding: 28px 34px 20px;
            flex: 1;
            display: flex;
            flex-direction: column;
        }
        h1, h2, h3 { font-family: 'Saira', sans-serif; margin: 0; }

        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 20px;
            padding-bottom: 18px;
            border-bottom: 2px solid #EAF0F3;
        }
        .dist-brand { display: flex; align-items: flex-start; gap: 14px; max-width: 58%; }
        .dist-logo {
            width: 64px;
            height: 64px;
            border-radius: 12px;
            border: 1px solid #e2e8f0;
            background: #ffffff;
            object-fit: contain;
            padding: 4px;
            flex-shrink: 0;
        }
        .dist-logo-fallback {
            width: 64px;
            height: 64px;
            border-radius: 12px;
            background: #142B3B;
            color: #F5B942;
            font-family: 'Saira', sans-serif;
            font-size: 22px;
            font-weight: 800;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .dist-name { font-size: 23px; font-weight: 800; color: #142B3B; line-height: 1.15; }
        .dist-industry { font-size: 11.5px; font-weight: 600; color: #D99C24; margin-top: 3px; }
        .dist-meta { font-size: 11px; color: #475569; margin-top: 5px; line-height: 1.5; }

        .doc-meta { text-align: right; max-width: 42%; }
        .doc-badge {
            display: inline-block;
            background: #142B3B;
            color: #F5B942;
            font-family: 'Saira', sans-serif;
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            padding: 4px 12px;
            border-radius: 6px;
        }
        .doc-number {
            font-family: 'Saira', sans-serif;
            font-size: 20px;
            font-weight: 800;
            color: #142B3B;
            margin-top: 7px;
        }
        .doc-details { font-size: 11px; color: #475569; margin-top: 4px; line-height: 1.6; }
        .header-barcode { margin-top: 8px; display: inline-block; max-width: 200px; }
        .header-barcode svg { width: 100%; height: 34px; display: block; }

        .parties {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
            margin-top: 20px;
            background: #F8FAFC;
            border: 1px solid #e2e8f0;
            border-radius: 10px;
            padding: 15px 18px;
            font-size: 12px;
            line-height: 1.65;
        }
        .info-heading {
            font-family: 'Saira', sans-serif;
            font-size: 10.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.07em;
            color: #64748b;
            margin-bottom: 5px;
        }
        .party-name { font-family: 'Saira', sans-serif; font-size: 15px; font-weight: 800; color: #142B3B; }
        .status-pill {
            display: inline-block;
            padding: 2px 9px;
            border-radius: 6px;
            font-family: 'Saira', sans-serif;
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.04em;
        }

        table.items {
            width: 100%;
            border-collapse: collapse;
            margin-top: 22px;
            font-size: 12.5px;
        }
        table.items th {
            background: #142B3B;
            color: #ffffff;
            text-align: left;
            padding: 10px 12px;
            font-family: 'Saira', sans-serif;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        table.items th.num, table.items td.num { text-align: right; white-space: nowrap; }
        table.items td {
            padding: 13px 12px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: top;
        }

        .summary-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 24px;
            margin-top: 22px;
        }
        .notes-col { flex: 1; }
        .notes-card {
            background: #FAFBFD;
            border: 1px solid #e2e8f0;
            border-radius: 10px;
            padding: 12px 14px;
            font-size: 12px;
            color: #334155;
            line-height: 1.55;
        }
        .slip-box {
            margin-top: 12px;
            border: 1px solid #e2e8f0;
            border-radius: 10px;
            padding: 10px;
            background: #ffffff;
            display: inline-block;
        }
        .slip-box img {
            max-width: 240px;
            max-height: 150px;
            border-radius: 6px;
            display: block;
            object-fit: contain;
        }

        .totals-col { width: 320px; flex-shrink: 0; }
        .tot-line {
            display: flex;
            justify-content: space-between;
            padding: 6px 4px;
            font-size: 12.5px;
            border-bottom: 1px solid #eef2f6;
        }
        .tot-grand {
            margin-top: 8px;
            background: #142B3B;
            color: #ffffff;
            border-radius: 10px;
            padding: 12px 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-family: 'Saira', sans-serif;
            font-size: 16px;
            font-weight: 800;
        }
        .tot-grand .amt { color: #F5B942; font-size: 18px; }

        .bottom-block { margin-top: auto; padding-top: 48px; }
        .signatures {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 28px;
            text-align: center;
            font-size: 11px;
            color: #475569;
        }
        .sig-line {
            border-top: 1px solid #94a3b8;
            padding-top: 6px;
            margin-top: 38px;
            font-weight: 600;
        }

        .invoice-footer {
            background: #F8FAFC;
            border-top: 1px solid #e2e8f0;
            padding: 12px 34px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 11px;
            color: #64748b;
            flex-shrink: 0;
        }
        .footer-brand img { height: 22px; width: auto; display: block; }

        @media print {
            body { background: #ffffff; padding: 0; }
            .actions { display: none !important; }
            .sheet {
                box-shadow: none;
                border: none;
                border-radius: 0;
                max-width: 100%;
                min-height: 277mm;
            }
            @page { size: A4 portrait; margin: 10mm; }
        }
    </style>
</head>
<body>
    <div class="actions">
        <div class="actions-left">
            Supplier Payment Invoice &bull; <strong>{{ $refCode }}</strong>
        </div>
        <div class="actions-right">
            <button type="button" onclick="window.print()" class="btn btn-gold">
                Print / Save PDF
            </button>
            <button type="button" onclick="window.close()" class="btn">
                Close
            </button>
        </div>
    </div>

    <div class="sheet">
        <div class="top-accent"></div>

        <div class="content">
            {{-- Header --}}
            <div class="header">
                <div class="dist-brand">
                    @if ($distributorLogoUrl)
                        <img src="{{ $distributorLogoUrl }}" alt="{{ $distributor->business_name }}" class="dist-logo" />
                    @else
                        <div class="dist-logo-fallback">
                            {{ strtoupper(substr((string) $distributor->business_name, 0, 2)) }}
                        </div>
                    @endif
                    <div>
                        <div class="dist-name">{{ $distributor->business_name }}</div>
                        @if ($distributor->resolved_industry)
                            <div class="dist-industry">{{ $distributor->resolved_industry }}</div>
                        @endif
                        <div class="dist-meta">
                            @if ($distributor->location_address)
                                {{ $distributor->location_address }}<br>
                            @endif
                            Tel: {{ $distributor->business_contact ?? '—' }}
                            @if ($distributor->business_email)
                                &bull; {{ $distributor->business_email }}
                            @endif
                        </div>
                    </div>
                </div>

                <div class="doc-meta">
                    <span class="doc-badge">Supplier Payment Invoice</span>
                    <div class="doc-number">{{ $refCode }}</div>
                    <div class="doc-details">
                        <strong>Payment Date:</strong> {{ $payment->payment_date?->format('M d, Y') ?? $payment->created_at?->format('M d, Y') }}<br>
                        <strong>Recorded:</strong> {{ $payment->created_at?->format('M d, Y h:i A') }}<br>
                        <strong>Recorded By:</strong> {{ $payment->recorder?->name ?? 'Distributor Portal' }}
                    </div>
                    <div class="header-barcode">
                        {!! $barcodeSvg !!}
                    </div>
                </div>
            </div>

            {{-- Parties --}}
            <div class="parties">
                <div>
                    <div class="info-heading">Paid To (Supplier)</div>
                    <div class="party-name">{{ $payment->supplier?->name ?? '—' }}</div>
                    @if ($payment->supplier?->contact_person)
                        <div>Contact: <strong>{{ $payment->supplier->contact_person }}</strong></div>
                    @endif
                    @if ($payment->supplier?->address)
                        <div>{{ $payment->supplier->address }}</div>
                    @endif
                    <div>
                        Tel: {{ $payment->supplier?->phone ?? '—' }}
                        @if ($payment->supplier?->email) &bull; {{ $payment->supplier->email }} @endif
                    </div>
                </div>

                <div>
                    <div class="info-heading">Payment &amp; GRN Details</div>
                    <div><strong>Payment Method:</strong> {{ $methodLabel }}</div>
                    @if ($payment->cheque_or_slip_ref)
                        <div><strong>Cheque / Bank Ref:</strong> {{ $payment->cheque_or_slip_ref }}</div>
                    @endif
                    <div>
                        <strong>GRN Invoice:</strong>
                        {{ $grn?->grn_invoice_no ?? 'General Account Payment' }}
                    </div>
                    @if ($grn)
                        <div>
                            <strong>GRN Payment Status:</strong>
                            <span class="status-pill" style="background: {{ $grnStatusBg }}; color: {{ $grnStatusColor }};">
                                {{ ucfirst($grnStatus ?: 'unpaid') }}
                            </span>
                        </div>
                    @endif
                </div>
            </div>

            {{-- Payment Table --}}
            <table class="items">
                <thead>
                    <tr>
                        <th style="width: 7%;">#</th>
                        <th style="width: 41%;">Payment Description</th>
                        <th style="width: 18%;">GRN / Ref</th>
                        <th style="width: 16%;">Method</th>
                        <th class="num" style="width: 18%;">Amount Paid (LKR)</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>1</td>
                        <td>
                            <div style="font-weight: 700; color: #142B3B;">
                                @if ($grn)
                                    Supplier GRN Settlement — {{ $grn->grn_invoice_no }}
                                @else
                                    Supplier Account Payment
                                @endif
                            </div>
                            <div style="font-size: 11px; color: #64748b; margin-top: 3px;">
                                Paid to {{ $payment->supplier?->name ?? 'Supplier' }} on {{ $payment->payment_date?->format('M d, Y') }}
                                @if ($payment->cheque_or_slip_ref)
                                    &bull; Ref: {{ $payment->cheque_or_slip_ref }}
                                @endif
                            </div>
                        </td>
                        <td style="font-family: monospace; font-weight: 700;">
                            {{ $grn?->grn_invoice_no ?? $refCode }}
                        </td>
                        <td>{{ $methodLabel }}</td>
                        <td class="num" style="font-weight: 800; font-size: 13.5px;">
                            {{ number_format((float) $payment->amount, 2) }}
                        </td>
                    </tr>
                </tbody>
            </table>

            {{-- Notes, Slip & Totals --}}
            <div class="summary-row">
                <div class="notes-col">
                    @if (filled($payment->notes))
                        <div class="notes-card">
                            <div class="info-heading">Payment Notes</div>
                            <div>{{ $payment->notes }}</div>
                        </div>
                    @endif

                    @if ($slipUrl)
                        <div class="slip-box">
                            <div class="info-heading" style="margin-bottom: 6px;">Attached Receipt / Bank Slip</div>
                            <img src="{{ $slipUrl }}" alt="Payment Slip {{ $refCode }}" />
                        </div>
                    @endif

                    <div style="margin-top: 12px; font-size: 10.5px; color: #64748b; line-height: 1.5;">
                        Payment voucher issued by {{ $distributor->business_name }} for supplier settlement records.
                    </div>
                </div>

                <div class="totals-col">
                    @if ($grn)
                        <div class="tot-line">
                            <span>GRN Invoice Total</span>
                            <strong>LKR {{ number_format((float) $grn->total_amount, 2) }}</strong>
                        </div>
                        <div class="tot-line">
                            <span>Total Paid on GRN</span>
                            <strong style="color: #047857;">LKR {{ number_format((float) $grn->paid_amount, 2) }}</strong>
                        </div>
                        <div class="tot-line">
                            <span>Remaining GRN Balance</span>
                            <strong style="color: {{ (float) $grn->balance_due > 0 ? '#b45309' : '#047857' }};">
                                LKR {{ number_format((float) $grn->balance_due, 2) }}
                            </strong>
                        </div>
                    @endif
                    <div class="tot-grand">
                        <span>Total Paid</span>
                        <span class="amt">LKR {{ number_format((float) $payment->amount, 2) }}</span>
                    </div>
                </div>
            </div>

            {{-- Signatures --}}
            <div class="bottom-block">
                <div class="signatures">
                    <div><div class="sig-line">Prepared By (Accounts)</div></div>
                    <div><div class="sig-line">Authorized By (Distributor)</div></div>
                    <div><div class="sig-line">Received By (Supplier &amp; Stamp)</div></div>
                </div>
            </div>
        </div>

        <div class="invoice-footer">
            <div class="footer-brand">
                <img src="{{ asset('images/bee2bix-logo.png') }}" alt="Bee2Bix" />
            </div>
            <div>&copy; {{ date('Y') }} Bee2Bix. All rights reserved.</div>
        </div>
    </div>

    @include('distributor.partials.printer-device-config')

    @if (! empty($autoPrint))
        <script>
            window.addEventListener('load', function () {
                setTimeout(function () { window.print(); }, 250);
            });
        </script>
    @endif
</body>
</html>
