<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <title>Retail Shop Performance Analytics — Bee2Bix</title>
    <style>
        @page { margin: 16mm 13mm 18mm 13mm; }
        body { font-family: DejaVu Sans, sans-serif; color: #142B3B; font-size: 10px; line-height: 1.45; margin: 0; }
        .head-tbl { width: 100%; border-collapse: collapse; border-bottom: 2.5px solid #142B3B; margin-bottom: 12px; }
        .head-tbl td { vertical-align: middle; padding-bottom: 8px; }
        .title { font-size: 16px; font-weight: bold; color: #142B3B; }
        .sub { font-size: 9px; color: #475569; margin-top: 2px; }
        .badge { display: inline-block; background: #F5B942; color: #0D1E2A; font-weight: bold; font-size: 9px; padding: 3px 9px; border-radius: 4px; text-transform: uppercase; }
        .pnl { background: #142B3B; color: #ffffff; border-radius: 6px; padding: 11px 13px; margin-bottom: 12px; }
        .pnl-tbl { width: 100%; border-collapse: collapse; margin-top: 7px; }
        .pnl-tbl td { width: 25%; padding: 6px 8px; border: 1px solid rgba(255,255,255,0.18); vertical-align: top; }
        .lbl { font-size: 8px; text-transform: uppercase; color: #cbd5e1; }
        .val { font-size: 12px; font-weight: bold; margin-top: 2px; }
        .kpi-tbl { width: 100%; border-collapse: separate; border-spacing: 6px; margin: 0 -6px 10px; }
        .kpi-tbl td { width: 25%; background: #F8FAFC; border: 1px solid #dce5ea; border-radius: 5px; padding: 7px 9px; vertical-align: top; }
        .kpi-lbl { font-size: 7.5px; text-transform: uppercase; color: #64748b; font-weight: bold; }
        .kpi-val { font-size: 11.5px; font-weight: bold; color: #142B3B; margin-top: 2px; }
        .kpi-sub { font-size: 8px; color: #64748b; margin-top: 2px; }
        .sec { font-size: 10.5px; font-weight: bold; color: #142B3B; background: #F4F7F9; border-left: 4px solid #F5B942; padding: 5px 9px; margin: 12px 0 6px; }
        table.data { width: 100%; border-collapse: collapse; font-size: 9px; }
        table.data th { background: #142B3B; color: #ffffff; text-align: left; padding: 5px 7px; font-size: 8px; text-transform: uppercase; }
        table.data td { padding: 5px 7px; border-bottom: 1px solid #e2e8f0; }
        .num { text-align: right; white-space: nowrap; }
        .footer { position: fixed; bottom: -12mm; left: 0; right: 0; border-top: 1px solid #cbd5e1; padding-top: 5px; font-size: 8px; color: #64748b; }
    </style>
</head>
<body>
    @php
        $m = $data['metrics'];
        $fmtQty = fn ($v) => rtrim(rtrim(number_format((float) $v, 2, '.', ''), '0'), '.');
    @endphp

    <table class="head-tbl">
        <tr>
            <td style="width: 65%;">
                @if ($bee2bixLogoDataUri)
                    <img src="{{ $bee2bixLogoDataUri }}" alt="Bee2Bix" style="height: 26px; margin-bottom: 4px;" /><br />
                @endif
                <div class="title">{{ $data['primary_shop']?->shop_name ?? $data['selected_owner']?->name ?? 'All Registered Shops (Platform Overview)' }}</div>
                <div class="sub">
                    @if ($data['selected_owner'])
                        Owner: {{ $data['selected_owner']->name }} &bull; {{ $data['selected_owner']->email }}
                        @if ($data['primary_shop']?->location) &bull; {{ $data['primary_shop']->location }} @endif
                    @else
                        Bee2Bix Super Admin — Platform-Wide Retail Shop Performance Analytics
                    @endif
                </div>
            </td>
            <td style="width: 35%; text-align: right;">
                <span class="badge">Retail Shop Analytics &amp; P&amp;L</span>
                <div style="font-weight: bold; font-size: 10px; margin-top: 4px;">Period: {{ $data['period_label'] }}</div>
                <div style="font-size: 8.5px; color: #64748b;">Generated: {{ now()->format('M d, Y h:i A') }}</div>
            </td>
        </tr>
    </table>

    <div class="pnl">
        <div style="font-size: 8.5px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.06em; color: #F5B942;">
            Shop Profit &amp; Loss Statement ({{ $data['period_label'] }})
        </div>
        <table class="pnl-tbl">
            <tr>
                <td>
                    <div class="lbl">POS Sales Revenue</div>
                    <div class="val">LKR {{ number_format($m['pos_revenue'], 2) }}</div>
                </td>
                <td>
                    <div class="lbl">FIFO COGS</div>
                    <div class="val" style="color: #fde68a;">- LKR {{ number_format($m['pos_cogs'], 2) }}</div>
                </td>
                <td>
                    <div class="lbl">Operating Expenses</div>
                    <div class="val" style="color: #fda4af;">- LKR {{ number_format($m['expenses_total'], 2) }}</div>
                </td>
                <td>
                    <div class="lbl">Net {{ $m['net_profit'] >= 0 ? 'Profit' : 'Loss' }} ({{ $m['net_margin_pct'] }}%)</div>
                    <div class="val" style="color: {{ $m['net_profit'] >= 0 ? '#6ee7b7' : '#fda4af' }};">
                        {{ $m['net_profit'] >= 0 ? '+' : '' }}LKR {{ number_format($m['net_profit'], 2) }}
                    </div>
                </td>
            </tr>
        </table>
    </div>

    <table class="kpi-tbl">
        <tr>
            <td>
                <div class="kpi-lbl">Retail POS Bills</div>
                <div class="kpi-val">{{ $m['pos_bills'] }}</div>
                <div class="kpi-sub">Gross Margin: {{ $m['gross_margin_pct'] }}%</div>
            </td>
            <td>
                <div class="kpi-lbl">Wholesale Orders Placed</div>
                <div class="kpi-val">{{ $m['wholesale_orders'] }}</div>
                <div class="kpi-sub">Spend: LKR {{ number_format($m['wholesale_spend'], 2) }}</div>
            </td>
            <td>
                <div class="kpi-lbl">Wholesale Payments Paid</div>
                <div class="kpi-val" style="color: #047857;">LKR {{ number_format($m['wholesale_paid'], 2) }}</div>
                <div class="kpi-sub">Credit Due: LKR {{ number_format($m['outstanding_payable'], 2) }}</div>
            </td>
            <td>
                <div class="kpi-lbl">Live Shelf Stock</div>
                <div class="kpi-val">{{ $fmtQty($m['shelf_units']) }} units</div>
                <div class="kpi-sub">{{ $m['shelf_products'] }} items &bull; Val: LKR {{ number_format($m['shelf_valuation'], 2) }}</div>
            </td>
        </tr>
    </table>

    <div class="sec">Top-Selling Retail POS Products</div>
    <table class="data">
        <thead>
            <tr>
                <th>Product</th>
                <th class="num">Qty Sold</th>
                <th class="num">Revenue (LKR)</th>
                <th class="num">Profit (LKR)</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($data['top_pos_products'] as $p)
                <tr>
                    <td style="font-weight: bold;">{{ $p->product_name }}</td>
                    <td class="num">{{ $fmtQty($p->total_qty) }}</td>
                    <td class="num">{{ number_format((float) $p->total_revenue, 2) }}</td>
                    <td class="num" style="font-weight: bold; color: #047857;">{{ number_format((float) $p->total_profit, 2) }}</td>
                </tr>
            @empty
                <tr><td colspan="4" style="text-align: center; color: #64748b;">No retail POS sales in this period.</td></tr>
            @endforelse
        </tbody>
    </table>

    <div class="sec">Connected Distributors &amp; Credit Accounts</div>
    <table class="data">
        <thead>
            <tr>
                <th>Shop</th>
                <th>Distributor</th>
                <th class="num">Orders</th>
                <th class="num">Wholesale Spend (LKR)</th>
                <th class="num">Credit Used / Limit (LKR)</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($data['distributor_breakdown'] as $d)
                <tr>
                    <td style="font-weight: bold;">{{ $d['shop_name'] }}</td>
                    <td>{{ $d['distributor_name'] }}</td>
                    <td class="num">{{ $d['orders_count'] }}</td>
                    <td class="num">{{ number_format($d['wholesale_spend'], 2) }}</td>
                    <td class="num">{{ number_format($d['credit_balance'], 2) }} / {{ number_format($d['credit_limit'], 2) }}</td>
                </tr>
            @empty
                <tr><td colspan="5" style="text-align: center; color: #64748b;">No connected distributors.</td></tr>
            @endforelse
        </tbody>
    </table>

    <div class="footer">
        <table style="width: 100%; border-collapse: collapse;">
            <tr>
                <td>&copy; {{ date('Y') }} Bee2Bix. All rights reserved.</td>
                <td style="text-align: right;">Super Admin Analytics Report</td>
            </tr>
        </table>
    </div>
</body>
</html>
