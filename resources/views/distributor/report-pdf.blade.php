<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <title>Distributor Performance Report — {{ $distributor->business_name }}</title>
    <style>
        @page { margin: 18mm 14mm 20mm 14mm; }
        body { font-family: DejaVu Sans, sans-serif; color: #142B3B; font-size: 10.5px; line-height: 1.45; margin: 0; }
        .header-tbl { width: 100%; border-collapse: collapse; border-bottom: 2.5px solid #142B3B; padding-bottom: 10px; margin-bottom: 14px; }
        .header-tbl td { vertical-align: middle; }
        .biz-name { font-size: 17px; font-weight: bold; color: #142B3B; }
        .biz-meta { font-size: 9.5px; color: #475569; margin-top: 2px; }
        .report-badge { display: inline-block; background: #F5B942; color: #0D1E2A; font-weight: bold; font-size: 9.5px; padding: 3px 9px; border-radius: 4px; text-transform: uppercase; }
        .pnl-box { background: #142B3B; color: #ffffff; border-radius: 6px; padding: 12px 14px; margin-bottom: 14px; }
        .pnl-tbl { width: 100%; border-collapse: collapse; margin-top: 8px; }
        .pnl-tbl td { padding: 6px 8px; border: 1px solid rgba(255,255,255,0.18); vertical-align: top; }
        .pnl-lbl { font-size: 8.5px; text-transform: uppercase; color: #cbd5e1; }
        .pnl-val { font-size: 13px; font-weight: bold; margin-top: 2px; }
        .sec-title { font-size: 11.5px; font-weight: bold; color: #142B3B; background: #F4F7F9; border-left: 4px solid #F5B942; padding: 5px 10px; margin: 14px 0 6px; }
        table.data { width: 100%; border-collapse: collapse; font-size: 9.5px; }
        table.data th { background: #142B3B; color: #ffffff; text-align: left; padding: 6px 8px; font-size: 8.5px; text-transform: uppercase; }
        table.data td { padding: 5.5px 8px; border-bottom: 1px solid #e2e8f0; }
        .num { text-align: right; }
        .footer { position: fixed; bottom: -14mm; left: 0; right: 0; border-top: 1px solid #cbd5e1; padding-top: 6px; font-size: 8.5px; color: #64748b; }
        .footer-tbl { width: 100%; border-collapse: collapse; }
    </style>
</head>
<body>
    @php
        $m = $report['metrics'];
    @endphp

    <table class="header-tbl">
        <tr>
            <td style="width: 65%;">
                @if ($distributorLogoDataUri)
                    <img src="{{ $distributorLogoDataUri }}" alt="Logo" style="height: 36px; margin-bottom: 4px;" /><br />
                @endif
                <div class="biz-name">{{ $distributor->business_name }}</div>
                <div class="biz-meta">{{ $distributor->location_address }} &bull; {{ $distributor->business_contact }} &bull; {{ $distributor->business_email }}</div>
            </td>
            <td style="width: 35%; text-align: right;">
                <span class="report-badge">Performance &amp; P&amp;L Report</span>
                <div style="font-weight: bold; font-size: 11px; margin-top: 5px;">Period: {{ $report['range_label'] }}</div>
                <div style="font-size: 9px; color: #64748b;">Generated: {{ now()->format('M d, Y h:i A') }}</div>
            </td>
        </tr>
    </table>

    <div class="pnl-box">
        <div style="font-size: 9px; font-weight: bold; letter-spacing: 0.06em; text-transform: uppercase; color: #F5B942;">
            Profit &amp; Loss Statement ({{ $report['range_label'] }})
        </div>
        <table class="pnl-tbl">
            <tr>
                <td style="width: 25%;">
                    <div class="pnl-lbl">Wholesale Revenue</div>
                    <div class="pnl-val">LKR {{ number_format($m['sales_revenue'], 2) }}</div>
                </td>
                <td style="width: 25%;">
                    <div class="pnl-lbl">Estimated COGS</div>
                    <div class="pnl-val" style="color: #fde68a;">LKR {{ number_format($m['estimated_cogs'], 2) }}</div>
                </td>
                <td style="width: 25%;">
                    <div class="pnl-lbl">Gross {{ $m['gross_profit'] >= 0 ? 'Profit' : 'Loss' }} ({{ $m['gross_margin_pct'] }}%)</div>
                    <div class="pnl-val" style="color: {{ $m['gross_profit'] >= 0 ? '#6ee7b7' : '#fda4af' }};">
                        LKR {{ number_format($m['gross_profit'], 2) }}
                    </div>
                </td>
                <td style="width: 25%;">
                    <div class="pnl-lbl">Net Cash Flow</div>
                    <div class="pnl-val" style="color: #F5B942;">LKR {{ number_format($m['net_cash_flow'], 2) }}</div>
                </td>
            </tr>
            <tr>
                <td>
                    <div class="pnl-lbl">Orders Placed</div>
                    <div class="pnl-val">{{ $m['orders_count'] }}</div>
                </td>
                <td>
                    <div class="pnl-lbl">Shop Credit Receivable</div>
                    <div class="pnl-val">LKR {{ number_format($m['outstanding_credit'], 2) }}</div>
                </td>
                <td>
                    <div class="pnl-lbl">Supplier Payables</div>
                    <div class="pnl-val">LKR {{ number_format($m['supplier_payables'], 2) }}</div>
                </td>
                <td>
                    <div class="pnl-lbl">Warehouse Stock Value</div>
                    <div class="pnl-val">LKR {{ number_format($m['stock_valuation'], 2) }}</div>
                </td>
            </tr>
        </table>
    </div>

    <div class="sec-title">Top-Selling Products ({{ $report['range_label'] }})</div>
    <table class="data">
        <thead>
            <tr>
                <th>Product</th>
                <th class="num">Units Sold</th>
                <th class="num">Revenue (LKR)</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($report['top_products'] as $item)
                <tr>
                    <td>{{ $item->product_name }}</td>
                    <td class="num">{{ rtrim(rtrim(number_format((float) $item->total_qty, 2), '0'), '.') }}</td>
                    <td class="num" style="font-weight: bold;">{{ number_format((float) $item->total_revenue, 2) }}</td>
                </tr>
            @empty
                <tr><td colspan="3" style="text-align: center; color: #64748b;">No sales in this period.</td></tr>
            @endforelse
        </tbody>
    </table>

    <div class="sec-title">Outstanding Retail Shop Credit</div>
    <table class="data">
        <thead>
            <tr>
                <th>Shop</th>
                <th>Owner / Contact</th>
                <th class="num">Credit Limit</th>
                <th class="num">Balance Due</th>
                <th class="num">Available</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($report['credit_shops'] as $shop)
                <tr>
                    <td style="font-weight: bold;">{{ $shop->shop_name }}</td>
                    <td>{{ $shop->owner_name }} ({{ $shop->contact_no }})</td>
                    <td class="num">{{ number_format((float) $shop->credit_limit, 2) }}</td>
                    <td class="num" style="font-weight: bold;">{{ number_format((float) $shop->credit_balance, 2) }}</td>
                    <td class="num">{{ number_format($shop->available_credit, 2) }}</td>
                </tr>
            @empty
                <tr><td colspan="5" style="text-align: center; color: #64748b;">No retail shops registered.</td></tr>
            @endforelse
        </tbody>
    </table>

    <div class="footer">
        <table class="footer-tbl">
            <tr>
                <td>
                    @if ($bee2bixLogoDataUri)
                        <img src="{{ $bee2bixLogoDataUri }}" alt="Bee2Bix" style="height: 14px; vertical-align: middle; margin-right: 6px;" />
                    @endif
                    &copy; {{ date('Y') }} Bee2Bix. All rights reserved.
                </td>
                <td style="text-align: right;">B2B Wholesale Inventory Platform</td>
            </tr>
        </table>
    </div>
</body>
</html>
