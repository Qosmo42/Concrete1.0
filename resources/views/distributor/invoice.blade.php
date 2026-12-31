@php
    $distributorLogoUrl = \App\Support\MediaStorage::url($distributor->business_logo);

    $invoiceCode = $order->invoice_number ?? $order->order_number;
    $barcodeSvg = \App\Support\Code128Barcode::toSvg($invoiceCode, 38, 1.35);
    $hideOtp = \App\Support\DistributorContext::isSalesRep();
    $totalUnits = (float) $order->items->sum('quantity');
    $fmtQty = fn ($val) => rtrim(rtrim(number_format((float) $val, 2, '.', ''), '0'), '.');

    $paymentStatusColor = match ($order->payment_status) {
        \App\Models\Order::PAYMENT_STATUS_PAID => '#047857',
        \App\Models\Order::PAYMENT_STATUS_PARTIAL => '#b45309',
        default => '#be123c',
    };
    $paymentStatusBg = match ($order->payment_status) {
        \App\Models\Order::PAYMENT_STATUS_PAID => '#ecfdf5',
        \App\Models\Order::PAYMENT_STATUS_PARTIAL => '#fffbeb',
        default => '#fff1f2',
    };
@endphp
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Invoice {{ $invoiceCode }} — {{ $distributor->business_name }}</title>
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
        .actions-left {
            font-size: 12px;
            color: #475569;
            font-weight: 500;
        }
        .actions-right {
            display: flex;
            gap: 8px;
        }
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
        .btn-navy { background: #142B3B; color: #ffffff; border-color: #142B3B; }
        .btn-gold { background: #F5B942; color: #0D1E2A; border-color: #D99C24; }
        .btn-gold:hover { background: #F8CB6E; }

        .sheet {
            max-width: 840px;
            min-height: 1080px;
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

        /* Header */
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 20px;
            padding-bottom: 18px;
            border-bottom: 2px solid #EAF0F3;
        }
        .dist-brand {
            display: flex;
            align-items: flex-start;
            gap: 14px;
            max-width: 58%;
        }
        .dist-logo {
            width: 64px;
            height: 64px;
            flex-shrink: 0;
            border-radius: 12px;
            border: 1px solid #dce5ea;
            background: #ffffff;
            object-fit: contain;
            padding: 4px;
        }
        .dist-initials {
            width: 64px;
            height: 64px;
            flex-shrink: 0;
            border-radius: 12px;
            background: #142B3B;
            color: #F5B942;
            display: flex;
            align-items: center;
            justify-content: center;
            font-family: 'Saira', sans-serif;
            font-size: 22px;
            font-weight: 800;
        }
        .dist-name {
            font-family: 'Saira', sans-serif;
            font-size: 22px;
            font-weight: 800;
            color: #142B3B;
            line-height: 1.15;
        }
        .dist-industry {
            font-size: 11px;
            font-weight: 600;
            color: #D99C24;
            margin-top: 2px;
        }
        .dist-meta {
            font-size: 11.5px;
            color: #475569;
            margin-top: 5px;
            line-height: 1.5;
        }

        .doc-meta {
            text-align: right;
            min-width: 240px;
        }
        .doc-badge {
            display: inline-block;
            background: #F5B942;
            color: #0D1E2A;
            font-family: 'Saira', sans-serif;
            font-weight: 800;
            font-size: 10.5px;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            padding: 4px 11px;
            border-radius: 6px;
            margin-bottom: 6px;
        }
        .doc-number {
            font-family: 'Saira', sans-serif;
            font-size: 18px;
            font-weight: 800;
            color: #142B3B;
            line-height: 1.2;
        }
        .doc-details {
            font-size: 11.5px;
            color: #334155;
            margin-top: 4px;
            line-height: 1.6;
        }
        .header-barcode {
            margin-top: 8px;
            margin-left: auto;
            max-width: 195px;
        }

        /* Info Parties Grid */
        .parties {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 18px;
            margin: 18px 0;
            padding: 15px 18px;
            background: #F4F7F9;
            border: 1px solid #DCE5EA;
            border-radius: 10px;
            font-size: 12px;
            line-height: 1.55;
        }
        .info-heading {
            font-family: 'Saira', sans-serif;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: #64748b;
            margin-bottom: 5px;
        }
        .party-name {
            font-family: 'Saira', sans-serif;
            font-size: 15px;
            font-weight: 800;
            color: #142B3B;
            margin-bottom: 2px;
        }
        .status-pill {
            display: inline-block;
            padding: 1px 8px;
            border-radius: 999px;
            font-size: 10.5px;
            font-weight: 700;
            text-transform: uppercase;
        }

        /* Items Table */
        table.items {
            width: 100%;
            border-collapse: collapse;
            margin-top: 4px;
            font-size: 12px;
        }
        table.items th {
            background: #142B3B;
            color: #ffffff;
            text-align: left;
            padding: 10px 10px;
            font-family: 'Saira', sans-serif;
            font-size: 10.5px;
            text-transform: uppercase;
            letter-spacing: 0.04em;
        }
        table.items td {
            padding: 10px 10px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: top;
        }
        table.items tbody tr:nth-child(even) td {
            background: #FAFBFD;
        }
        .num { text-align: right !important; white-space: nowrap; }
        .center { text-align: center !important; }
        .prod-sub {
            font-size: 10px;
            color: #64748b;
            margin-top: 2px;
        }
        .qty-pill {
            display: inline-block;
            background: #ecfdf5;
            color: #047857;
            border: 1px solid #a7f3d0;
            font-weight: 700;
            padding: 2px 9px;
            border-radius: 6px;
            font-size: 11px;
        }

        /* Summary & Totals */
        .summary-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 24px;
            margin-top: 18px;
        }
        .notes-col {
            flex: 1;
            font-size: 11.5px;
            color: #475569;
        }
        .notes-card {
            background: #F8FAFC;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 10px 12px;
        }
        .totals-col {
            width: 300px;
            flex-shrink: 0;
        }
        .tot-line {
            display: flex;
            justify-content: space-between;
            padding: 6px 10px;
            font-size: 12px;
            border-bottom: 1px solid #e2e8f0;
        }
        .tot-grand {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-top: 6px;
            padding: 10px 12px;
            border-radius: 8px;
            background: #142B3B;
            color: #ffffff;
            font-family: 'Saira', sans-serif;
            font-size: 15px;
            font-weight: 800;
        }
        .tot-grand .amt { color: #F5B942; font-size: 16.5px; }

        /* Signatures pushed near bottom of sheet */
        .bottom-block {
            margin-top: auto;
            padding-top: 56px;
        }
        .signatures {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 28px;
            font-size: 11px;
            color: #64748b;
            text-align: center;
        }
        .sig-line {
            border-top: 1px solid #94a3b8;
            padding-top: 6px;
        }

        /* Bee2Bix Footer */
        .invoice-footer {
            margin-top: 24px;
            padding: 12px 34px;
            border-top: 1px solid #DCE5EA;
            background: #F8FAFC;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            flex-shrink: 0;
        }
        .footer-brand {
            display: inline-flex;
            align-items: center;
            gap: 8px;
        }
        .footer-brand img {
            height: 22px;
            width: auto;
            object-fit: contain;
        }
        .footer-copy {
            font-size: 10.5px;
            color: #64748b;
            text-align: right;
        }

        @media print {
            body { background: #ffffff; padding: 0; }
            .actions { display: none !important; }
            .sheet {
                max-width: 100%;
                min-height: 277mm;
                border: none;
                border-radius: 0;
                box-shadow: none;
            }
            @page { size: A4 portrait; margin: 10mm; }
        }
    </style>
</head>
<body>
    <div class="actions">
        <div class="actions-left">
            Wholesale Invoice &bull; <strong>{{ $invoiceCode }}</strong>
        </div>
        <div class="actions-right">
            <button type="button" class="btn btn-gold" onclick="window.print()">Print / Save PDF Invoice</button>
            <button type="button" class="btn" onclick="window.close()">Close</button>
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
                        <div class="dist-initials">{{ strtoupper(mb_substr($distributor->business_name, 0, 2)) }}</div>
                    @endif
                    <div>
                        <h1 class="dist-name">{{ $distributor->business_name }}</h1>
                        @if ($distributor->resolved_industry)
                            <div class="dist-industry">{{ $distributor->resolved_industry }}</div>
                        @endif
                        <div class="dist-meta">
                            {{ $distributor->location_address }}<br>
                            Tel: {{ $distributor->business_contact }} &bull; {{ $distributor->business_email }}
                        </div>
                    </div>
                </div>

                <div class="doc-meta">
                    <span class="doc-badge">Wholesale Delivery Invoice</span>
                    <div class="doc-number">{{ $order->invoice_number ?? 'DRAFT INVOICE' }}</div>
                    <div class="doc-details">
                        <strong>Order No:</strong> {{ $order->order_number }}<br>
                        <strong>Invoice Date:</strong> {{ ($order->ready_at ?? $order->created_at)?->format('M d, Y h:i A') }}<br>
                        <strong>Status:</strong> {{ str($order->status)->replace('_', ' ')->title() }}
                    </div>
                    <div class="header-barcode">
                        {!! $barcodeSvg !!}
                    </div>
                </div>
            </div>

            {{-- Parties --}}
            <div class="parties">
                <div>
                    <div class="info-heading">Bill &amp; Deliver To (Retail Shop)</div>
                    <div class="party-name">{{ $order->shop?->shop_name ?? '—' }}</div>
                    <div>Owner: <strong>{{ $order->shop?->owner_name ?? '—' }}</strong></div>
                    @if ($order->shop?->location)
                        <div>{{ $order->shop->location }}</div>
                    @endif
                    <div>
                        Tel: {{ $order->shop?->contact_no ?? '—' }}
                        @if ($order->shop?->email) &bull; {{ $order->shop->email }} @endif
                    </div>
                </div>

                <div>
                    <div class="info-heading">Delivery &amp; Payment Details</div>
                    <div>
                        <strong>Payment Method:</strong>
                        {{ $order->payment_method === \App\Models\Order::PAYMENT_CREDIT ? 'Credit Account' : 'Cash on Delivery (COD)' }}
                    </div>
                    <div>
                        <strong>Payment Status:</strong>
                        <span class="status-pill" style="background: {{ $paymentStatusBg }}; color: {{ $paymentStatusColor }};">
                            {{ ucfirst($order->payment_status) }}
                        </span>
                    </div>
                    <div>
                        <strong>Sales Rep / Driver:</strong>
                        {{ $order->salesRep?->name ?? 'Assigned at Dispatch' }}
                        @if ($order->salesRep?->phone)
                            ({{ $order->salesRep->phone }})
                        @endif
                    </div>
                    @if ($order->delivery_otp && ! $hideOtp)
                        <div>
                            <strong>Delivery OTP:</strong>
                            <span style="font-family: monospace; font-weight: 700; background: #fef3c7; color: #92400e; padding: 1px 6px; border-radius: 4px;">
                                {{ $order->delivery_otp }}
                            </span>
                        </div>
                    @endif
                </div>
            </div>

            {{-- Line Items --}}
            <table class="items">
                <thead>
                    <tr>
                        <th style="width: 5%;">#</th>
                        <th style="width: 39%;">Product Description</th>
                        <th class="center" style="width: 11%;">Qty</th>
                        <th class="num" style="width: 16%;">Unit Price (LKR)</th>
                        <th class="num" style="width: 11%;">Disc %</th>
                        <th class="num" style="width: 18%;">Line Total (LKR)</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach ($order->items as $idx => $item)
                        @php
                            $prod = $item->product;
                            $subParts = array_filter([
                                $prod?->size_with_dimension ? 'Size: ' . $prod->size_with_dimension : null,
                                $prod?->product_code ? 'Code: ' . $prod->product_code : null,
                                $prod?->barcode ? 'Barcode: ' . $prod->barcode : null,
                            ]);
                        @endphp
                        <tr>
                            <td>{{ $idx + 1 }}</td>
                            <td>
                                <div style="font-weight: 600; color: #142B3B;">{{ $item->product_name }}</div>
                                @if (! empty($subParts))
                                    <div class="prod-sub">{{ implode(' | ', $subParts) }}</div>
                                @endif
                            </td>
                            <td class="center">
                                <span class="qty-pill">{{ $fmtQty($item->quantity) }}</span>
                            </td>
                            <td class="num">{{ number_format((float) $item->unit_price, 2) }}</td>
                            <td class="num">{{ $fmtQty($item->discount_percentage) }}%</td>
                            <td class="num" style="font-weight: 700;">{{ number_format((float) $item->line_total, 2) }}</td>
                        </tr>
                    @endforeach
                </tbody>
            </table>

            {{-- Notes & Totals --}}
            <div class="summary-row">
                <div class="notes-col">
                    @if (filled($order->notes))
                        <div class="notes-card">
                            <div class="info-heading">Order / Delivery Notes</div>
                            <div>{{ $order->notes }}</div>
                        </div>
                    @endif
                    <div style="margin-top: 10px; font-size: 10.5px; color: #64748b; line-height: 1.5;">
                        Please inspect all delivered items upon receipt before signing or confirming delivery OTP.
                    </div>
                </div>

                <div class="totals-col">
                    <div class="tot-line">
                        <span>Total Units</span>
                        <strong>{{ $fmtQty($totalUnits) }}</strong>
                    </div>
                    <div class="tot-line">
                        <span>Subtotal</span>
                        <span>LKR {{ number_format((float) $order->subtotal, 2) }}</span>
                    </div>
                    @if ((float) $order->discount_total > 0)
                        <div class="tot-line" style="color: #047857; font-weight: 600;">
                            <span>Wholesale Discount</span>
                            <span>- LKR {{ number_format((float) $order->discount_total, 2) }}</span>
                        </div>
                    @endif
                    <div class="tot-grand">
                        <span>Total Payable</span>
                        <span class="amt">LKR {{ number_format((float) $order->total_amount, 2) }}</span>
                    </div>
                </div>
            </div>

            {{-- Signatures --}}
            <div class="bottom-block">
                <div class="signatures">
                    <div><div class="sig-line">Prepared By (Warehouse)</div></div>
                    <div><div class="sig-line">Delivered By (Sales Rep / Driver)</div></div>
                    <div><div class="sig-line">Received By (Shop Owner &amp; Stamp)</div></div>
                </div>
            </div>
        </div>

        {{-- Bee2Bix Branded Footer --}}
        <div class="invoice-footer">
            <div class="footer-brand">
                <img src="{{ asset('images/bee2bix-logo.png') }}" alt="Bee2Bix" />
            </div>
            <div class="footer-copy">
                &copy; {{ date('Y') }} Bee2Bix. All rights reserved.
            </div>
        </div>
    </div>

    @include('distributor.partials.printer-device-config')
</body>
</html>
