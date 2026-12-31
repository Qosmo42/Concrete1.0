<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Receipt {{ $sale->bill_number }} — {{ $shop?->shop_name ?? $user->name }}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Lexend:wght@400;500;600;700&family=Saira:wght@700;800&display=swap" rel="stylesheet" />
    <style>
        * { box-sizing: border-box; }
        body {
            margin: 0;
            padding: 24px 16px;
            background: #EAF0F3;
            color: #0D1E2A;
            font-family: 'Lexend', ui-sans-serif, system-ui, sans-serif;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .toolbar {
            max-width: {{ $layout === 'a4' ? '790px' : ($layout === 'thermal58' ? '260px' : '380px') }};
            margin: 0 auto 16px;
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .toolbar-group { display: flex; gap: 6px; }
        .btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 8px 14px;
            border-radius: 10px;
            font-family: 'Saira', sans-serif;
            font-size: 12px;
            font-weight: 700;
            text-decoration: none;
            border: 1px solid #cbd5e1;
            background: #ffffff;
            color: #142B3B;
            cursor: pointer;
        }
        .btn-primary { background: #142B3B; color: #ffffff; border-color: #142B3B; }
        .btn-honey { background: #F5B942; color: #0D1E2A; border-color: #D99C24; }
        .btn-active { background: #142B3B; color: #F5B942; border-color: #142B3B; }

        .sheet {
            position: relative;
            margin: 0 auto;
            background: #ffffff;
            border-radius: 14px;
            box-shadow: 0 12px 32px -12px rgba(20, 43, 59, 0.22);
            overflow: hidden;
            max-width: {{ $layout === 'a4' ? '790px' : ($layout === 'thermal58' ? '230px' : '340px') }};
        }
        .top-accent {
            height: 5px;
            background: linear-gradient(90deg, #142B3B, #F5B942, #142B3B);
        }
        .void-stamp {
            position: absolute;
            top: 42%;
            left: 50%;
            transform: translate(-50%, -50%) rotate(-18deg);
            border: 4px solid rgba(225, 29, 72, 0.6);
            color: rgba(225, 29, 72, 0.65);
            font-family: 'Saira', sans-serif;
            font-size: {{ $layout === 'a4' ? '56px' : '32px' }};
            font-weight: 800;
            padding: 6px 22px;
            border-radius: 10px;
            letter-spacing: 0.14em;
            pointer-events: none;
            z-index: 10;
        }
        .inner {
            padding: {{ $layout === 'a4' ? '28px 32px 24px' : '18px 16px 16px' }};
        }
        .shop-head {
            text-align: center;
            padding-bottom: 12px;
            border-bottom: 1.5px dashed #cbd5e1;
        }
        .shop-logo {
            height: {{ $layout === 'a4' ? '56px' : '44px' }};
            width: auto;
            max-width: 140px;
            object-fit: contain;
            margin: 0 auto 6px;
            display: block;
        }
        .shop-name {
            font-family: 'Saira', sans-serif;
            font-size: {{ $layout === 'a4' ? '22px' : '18px' }};
            font-weight: 800;
            color: #142B3B;
            margin: 0;
        }
        .shop-meta {
            font-size: {{ $layout === 'a4' ? '12px' : '10.5px' }};
            color: #475569;
            margin-top: 3px;
            line-height: 1.45;
        }
        .meta-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 4px 12px;
            padding: 10px 0;
            border-bottom: 1.5px dashed #cbd5e1;
            font-size: {{ $layout === 'a4' ? '12px' : '10.5px' }};
        }
        .meta-row-right { text-align: right; }
        .meta-label { color: #64748b; }
        .meta-val { font-weight: 700; color: #142B3B; }

        table.items {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
            font-size: {{ $layout === 'a4' ? '12.5px' : '11px' }};
        }
        table.items th {
            text-align: left;
            padding: {{ $layout === 'a4' ? '9px 8px' : '6px 2px' }};
            background: {{ $layout === 'a4' ? '#142B3B' : '#F4F7F9' }};
            color: {{ $layout === 'a4' ? '#ffffff' : '#142B3B' }};
            font-family: 'Saira', sans-serif;
            font-size: {{ $layout === 'a4' ? '11px' : '10px' }};
            text-transform: uppercase;
            letter-spacing: 0.04em;
            border-bottom: 1px solid #cbd5e1;
        }
        table.items td {
            padding: {{ $layout === 'a4' ? '9px 8px' : '6px 2px' }};
            border-bottom: 1px solid #eef2f6;
            vertical-align: top;
        }
        .num { text-align: right; white-space: nowrap; }
        .item-name { font-weight: 600; color: #142B3B; }
        .item-sub { font-size: {{ $layout === 'a4' ? '10.5px' : '9.5px' }}; color: #64748b; }

        .totals {
            margin-top: 12px;
            padding-top: 10px;
            border-top: 1.5px dashed #cbd5e1;
            font-size: {{ $layout === 'a4' ? '13px' : '11.5px' }};
        }
        .tot-row {
            display: flex;
            justify-content: space-between;
            padding: 3px 0;
        }
        .tot-grand {
            margin-top: 6px;
            padding: 8px 10px;
            border-radius: 8px;
            background: #142B3B;
            color: #ffffff;
            font-family: 'Saira', sans-serif;
            font-size: {{ $layout === 'a4' ? '17px' : '14px' }};
            font-weight: 800;
        }
        .tot-grand .val { color: #F5B942; }

        .barcode-box {
            margin-top: 16px;
            padding: 12px 10px 10px;
            border: 1px solid #e2e8f0;
            border-radius: 10px;
            background: #FAFBFD;
            text-align: center;
        }
        .barcode-wrap {
            max-width: {{ $layout === 'a4' ? '290px' : '240px' }};
            margin: 0 auto;
        }
        .barcode-text {
            margin-top: 4px;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.14em;
            color: #142B3B;
        }
        .barcode-hint {
            margin-top: 2px;
            font-size: 9.5px;
            color: #64748b;
        }

        .footer {
            margin-top: 14px;
            padding-top: 10px;
            border-top: 1px solid #e2e8f0;
            text-align: center;
        }
        .thank-you {
            font-family: 'Saira', sans-serif;
            font-size: 12px;
            font-weight: 700;
            color: #142B3B;
        }
        .bee-foot {
            margin-top: 6px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 10px;
            color: #64748b;
        }
        .bee-foot img { height: 14px; width: auto; }

        @media print {
            body { background: #ffffff; padding: 0; }
            .toolbar { display: none !important; }
            .sheet { box-shadow: none; border-radius: 0; max-width: {{ $layout === 'a4' ? '100%' : ($layout === 'thermal58' ? '58mm' : '80mm') }}; }
            @page { margin: {{ $layout === 'a4' ? '10mm' : '2mm' }}; }
        }
    </style>
</head>
<body>
    <div class="toolbar">
        <div class="toolbar-group">
            <a href="{{ route('shop.pos.receipt', ['sale' => $sale->id, 'layout' => 'thermal58']) }}"
               class="btn {{ $layout === 'thermal58' ? 'btn-active' : '' }}">58mm</a>
            <a href="{{ route('shop.pos.receipt', ['sale' => $sale->id, 'layout' => 'thermal']) }}"
               class="btn {{ $layout === 'thermal' ? 'btn-active' : '' }}">80mm</a>
            <a href="{{ route('shop.pos.receipt', ['sale' => $sale->id, 'layout' => 'a4']) }}"
               class="btn {{ $layout === 'a4' ? 'btn-active' : '' }}">A4</a>
        </div>
        <div class="toolbar-group">
            <button type="button" onclick="window.print()" class="btn btn-honey">Print Bill</button>
            <button type="button" onclick="window.close()" class="btn">Close</button>
        </div>
    </div>

    <div class="sheet">
        <div class="top-accent"></div>

        @if ($sale->status === \App\Models\ShopSale::STATUS_VOIDED)
            <div class="void-stamp">VOIDED</div>
        @endif

        <div class="inner">
            <div class="shop-head">
                @if (($showLogo ?? true) && $shopLogoUrl)
                    <img src="{{ $shopLogoUrl }}" alt="{{ $shop?->shop_name ?? $user->name }}" class="shop-logo" />
                @endif
                <h1 class="shop-name">{{ $shop?->shop_name ?? $user->name }}</h1>
                <div class="shop-meta">
                    @if ($shop?->location)
                        <div>{{ $shop->location }}</div>
                    @endif
                    <div>
                        Tel: {{ $shop?->contact_no ?? $user->phone ?? '—' }}
                        @if ($user->email) &bull; {{ $user->email }} @endif
                    </div>
                </div>
            </div>

            <div class="meta-grid">
                <div>
                    <span class="meta-label">Bill No:</span>
                    <span class="meta-val">{{ $sale->bill_number }}</span>
                </div>
                <div class="meta-row-right">
                    <span class="meta-label">Date:</span>
                    <span class="meta-val">{{ $sale->sold_at?->format('M d, Y h:i A') }}</span>
                </div>
                <div>
                    <span class="meta-label">Customer:</span>
                    <span class="meta-val">{{ $sale->customer_name ?: 'Walk-in Customer' }}</span>
                    @if ($sale->customer_phone)
                        <span class="meta-label">({{ $sale->customer_phone }})</span>
                    @endif
                </div>
                <div class="meta-row-right">
                    <span class="meta-label">Payment:</span>
                    <span class="meta-val">{{ strtoupper(str_replace('_', ' ', $sale->payment_method)) }}</span>
                </div>
            </div>

            <table class="items">
                <thead>
                    <tr>
                        <th>Item</th>
                        <th class="num">Qty</th>
                        <th class="num">Price</th>
                        <th class="num">Total</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach ($sale->items as $idx => $item)
                        <tr>
                            <td>
                                <div class="item-name">{{ $idx + 1 }}. {{ $item->product_name }}</div>
                                @if ($item->product_code || $item->discount_amount > 0)
                                    <div class="item-sub">
                                        @if ($item->product_code) Code: {{ $item->product_code }} @endif
                                        @if ($item->discount_amount > 0)
                                            &bull; Disc: -LKR {{ number_format((float) $item->discount_amount, 2) }}
                                        @endif
                                    </div>
                                @endif
                            </td>
                            <td class="num">
                                {{ rtrim(rtrim(number_format((float) $item->quantity, 3, '.', ''), '0'), '.') }}
                                @if ($item->unit_label && strtolower($item->unit_label) !== 'unit')
                                    <span style="font-size: 9.5px; color: #475569;">{{ $item->unit_label }}</span>
                                @endif
                            </td>
                            <td class="num">{{ number_format((float) $item->unit_price, 2) }}</td>
                            <td class="num" style="font-weight: 700;">{{ number_format((float) $item->line_total, 2) }}</td>
                        </tr>
                    @endforeach
                </tbody>
            </table>

            <div class="totals">
                <div class="tot-row">
                    <span>Subtotal ({{ $sale->items->count() }} item{{ $sale->items->count() === 1 ? '' : 's' }})</span>
                    <span>LKR {{ number_format((float) $sale->subtotal, 2) }}</span>
                </div>
                @if ((float) $sale->discount_amount > 0)
                    <div class="tot-row" style="color: #047857; font-weight: 600;">
                        <span>Total Discount</span>
                        <span>- LKR {{ number_format((float) $sale->discount_amount, 2) }}</span>
                    </div>
                @endif
                <div class="tot-row tot-grand">
                    <span>GRAND TOTAL</span>
                    <span class="val">LKR {{ number_format((float) $sale->total_amount, 2) }}</span>
                </div>

                @if ($sale->payment_method === \App\Models\ShopSale::METHOD_CASH)
                    <div class="tot-row" style="margin-top: 6px;">
                        <span>Cash Tendered</span>
                        <span>LKR {{ number_format((float) $sale->amount_tendered, 2) }}</span>
                    </div>
                    <div class="tot-row" style="font-weight: 700; color: #142B3B;">
                        <span>Balance / Change</span>
                        <span>LKR {{ number_format((float) $sale->change_amount, 2) }}</span>
                    </div>
                @endif
            </div>

            @if ($showBarcode ?? true)
                <div class="barcode-box">
                    <div class="barcode-wrap">{!! $barcodeSvg !!}</div>
                    <div class="barcode-text">{{ $sale->bill_number }}</div>
                    <div class="barcode-hint">Scan this barcode to verify bill or process returns</div>
                </div>
            @endif

            @if ($sale->notes)
                <div style="margin-top: 10px; font-size: 10.5px; color: #475569; text-align: center;">
                    Note: {{ $sale->notes }}
                </div>
            @endif

            <div class="footer">
                <div class="thank-you">{{ $footerMessage ?? 'Thank you for shopping with us!' }}</div>
                <div class="bee-foot">
                    <img src="{{ asset('images/bee2bix-logo.png') }}" alt="Bee2Bix" />
                    <span>&copy; 2026 Bee2Bix. All rights reserved.</span>
                </div>
            </div>
        </div>
    </div>

    @if ($autoPrint)
        <script>
            window.addEventListener('load', function () {
                setTimeout(function () { window.print(); }, 250);
            });
        </script>
    @endif
</body>
</html>
