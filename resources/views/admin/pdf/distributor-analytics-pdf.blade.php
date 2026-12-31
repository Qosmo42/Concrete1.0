<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <title>Distributor Performance Analytics — Bee2Bix</title>
    <style>
        @page { margin: 16mm 13mm 18mm 13mm; }
        body { font-family: DejaVu Sans, sans-serif; color: #142B3B; font-size: 10px; line-height: 1.45; margin: 0; }
        .head-tbl { width: 100%; border-collapse: collapse; border-bottom: 2.5px solid #142B3B; margin-bottom: 12px; padding-bottom: 8px; }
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
                <div class="title">{{ $data['selected_distributor']?->business_name ?? 'All Distributors (Platform Overview)' }}</div>
                <div class="sub">
                    @if ($data['selected_distributor'])
                        {{ $data['selected_distributor']->distributor_code }} &bull; {{ $data['selected_distributor']->resolved_industry }} &bull; Plan: {{ $data['selected_distributor']->subscription_plan }}
                    @else
                        Bee2Bix Super Admin — Platform-Wide Distributor Performance Analytics
                    @endif
                </div>
            </td>
            <td style="width: 35%; text-align: right;">
                <span class="badge">Distributor Analytics &amp; P&amp;L</span>
                <div style="font-weight: bold; font-size: 10px; margin-top: 4px;">Period: {{ $data['period_label'] }}</div>
                <div style="font-size: 8.5px; color: #64748b;">Generated: {{ now()->format('M d, Y h:i A') }}</div>
            </td>
        </tr>
    </table>

    <div class="pnl">
        <div style="font-size: 8.5px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.06em; color: #F5B942;">
            Distributor Profit &amp; Loss Statement ({{ $data['period_label'] }})
        </div>
        <table class="pnl-tbl">
            <tr>
                <td>
                    <div class="lbl">Wholesale Sales Revenue</div>
                    <div class="val">LKR {{ number_format($m['wholesale_revenue'], 2) }}</div>
                </td>
                <td>
                    <div class="lbl">Estimated COGS (GRN)</div>
                    <div class="val" style="color: #fde68a;">- LKR {{ number_format($m['estimated_cogs'], 2) }}</div>
                </td>
                <td>
                    <div class="lbl">Gross {{ $m['gross_profit'] >= 0 ? 'Profit' : 'Loss' }} ({{ $m['profit_margin_pct'] }}%)</div>
                    <div class="val" style="color: {{ $m['gross_profit'] >= 0 ? '#6ee7b7' : '#fda4af' }};">
                        {{ $m['gross_profit'] >= 0 ? '+' : '' }}LKR {{ number_format($m['gross_profit'], 2) }}
                    </div>
                </td>
                <td>
                    <div class="lbl">Net Cash Flow (In - Out)</div>
                    <div class="val" style="color: #F5B942;">LKR {{ number_format($m['net_cash_position'], 2) }}</div>
                </td>
            </tr>
        </table>
    </div>

    <table class="kpi-tbl">
        <tr>
            <td>
                <div class="kpi-lbl">Wholesale Orders</div>
                <div class="kpi-val">{{ $m['total_orders'] }}</div>
                <div class="kpi-sub">{{ $m['delivered_orders'] }} delivered &bull; {{ $m['active_orders'] }} active</div>
            </td>
            <td>
                <div class="kpi-lbl">COD vs Credit Sales</div>
                <div class="kpi-val">COD: {{ number_format($m['cod_revenue'], 0) }}</div>
                <div class="kpi-sub">Credit: LKR {{ number_format($m['credit_revenue'], 2) }}</div>
            </td>
            <td>
                <div class="kpi-lbl">Shop Payments Collected</div>
                <div class="kpi-val" style="color: #047857;">LKR {{ number_format($m['payments_approved'], 2) }}</div>
                <div class="kpi-sub">Pending: LKR {{ number_format($m['payments_pending'], 2) }}</div>
            </td>
            <td>
                <div class="kpi-lbl">Outstanding Shop Credit</div>
                <div class="kpi-val" style="color: #b45309;">LKR {{ number_format($m['outstanding_credit'], 2) }}</div>
                <div class="kpi-sub">Across {{ $m['shops_count'] }} shops</div>
            </td>
        </tr>
        <tr>
            <td>
                <div class="kpi-lbl">GRN Stock Intake</div>
                <div class="kpi-val">LKR {{ number_format($m['grn_spend'], 2) }}</div>
                <div class="kpi-sub">{{ $m['grn_count'] }} GRN(s)</div>
            </td>
            <td>
                <div class="kpi-lbl">Supplier Payments</div>
                <div class="kpi-val">LKR {{ number_format($m['supplier_paid'], 2) }}</div>
                <div class="kpi-sub">Payable: LKR {{ number_format($m['supplier_payable'], 2) }}</div>
            </td>
            <td>
                <div class="kpi-lbl">Warehouse Stock</div>
                <div class="kpi-val">{{ $fmtQty($m['total_stock_units']) }} units</div>
                <div class="kpi-sub">{{ $m['total_products'] }} SKUs &bull; {{ $m['low_stock_products'] }} low</div>
            </td>
            <td>
                <div class="kpi-lbl">Stock Valuation (Cost)</div>
                <div class="kpi-val" style="color: #047857;">LKR {{ number_format($m['stock_valuation'], 2) }}</div>
                <div class="kpi-sub">Active GRN batches</div>
            </td>
        </tr>
    </table>

    <div class="sec">Top-Selling Products</div>
    <table class="data">
        <thead>
            <tr>
                <th>Product</th>
                <th class="num">Qty Sold</th>
                <th class="num">Revenue (LKR)</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($data['top_products'] as $p)
                <tr>
                    <td style="font-weight: bold;">{{ $p->product_name }}</td>
                    <td class="num">{{ $fmtQty($p->total_qty) }}</td>
                    <td class="num" style="font-weight: bold;">{{ number_format((float) $p->total_revenue, 2) }}</td>
                </tr>
            @empty
                <tr><td colspan="3" style="text-align: center; color: #64748b;">No product orders in this period.</td></tr>
            @endforelse
        </tbody>
    </table>

    <div class="sec">Top Ordering Retail Shops</div>
    <table class="data">
        <thead>
            <tr>
                <th>Shop</th>
                <th>Owner</th>
                <th class="num">Orders</th>
                <th class="num">Total Spend (LKR)</th>
                <th class="num">Credit Balance (LKR)</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($data['top_shops'] as $s)
                <tr>
                    <td style="font-weight: bold;">{{ $s->shop_name }}</td>
                    <td>{{ $s->owner_name }}</td>
                    <td class="num">{{ $s->orders_count }}</td>
                    <td class="num" style="font-weight: bold;">{{ number_format((float) $s->total_spend, 2) }}</td>
                    <td class="num">{{ number_format((float) $s->credit_balance, 2) }}</td>
                </tr>
            @empty
                <tr><td colspan="5" style="text-align: center; color: #64748b;">No shop orders in this period.</td></tr>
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
