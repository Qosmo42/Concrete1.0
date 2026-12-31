<x-filament-panels::page>
    @php
        $data = $this->getReportData();
        $m = $data['metrics'];
        $topProducts = $data['top_products'];
        $creditShops = $data['credit_shops'];
        $unpaidGrns = $data['unpaid_grns'];
        $lowStock = $data['low_stock'];
        $queryParams = array_filter([
            'period' => $this->period,
            'from' => $this->period === 'custom' ? $this->customFrom : null,
            'to' => $this->period === 'custom' ? $this->customTo : null,
        ]);
    @endphp

    <style>
        .bee-filter-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 0.875rem; padding: 0.85rem 1.15rem; margin-bottom: 1.25rem; }
        .bee-pills { display: flex; flex-wrap: wrap; gap: 0.4rem; }
        .bee-pill { padding: 0.42rem 0.85rem; border-radius: 0.55rem; border: 1px solid #dce5ea; background: #f8fafc; color: #142B3B; font-family: 'Saira', sans-serif; font-size: 0.78rem; font-weight: 700; cursor: pointer; }
        .bee-pill.active { background: #142B3B; color: #F5B942; border-color: #142B3B; }
        .bee-dates { display: flex; align-items: center; gap: 0.45rem; font-size: 0.78rem; color: #475569; }
        .bee-dates input { border: 1px solid #cbd5e1; border-radius: 0.5rem; padding: 0.35rem 0.55rem; font-size: 0.78rem; color: #142B3B; }
        .bee-export-bar { display: flex; flex-wrap: wrap; gap: 0.65rem; margin-bottom: 1.35rem; }
        .bee-export-btn { display: inline-flex; align-items: center; gap: 0.45rem; background: #142B3B; color: #fff; padding: 0.55rem 1rem; border-radius: 0.625rem; font-family: 'Saira', sans-serif; font-size: 0.8rem; font-weight: 700; text-decoration: none; border: none; cursor: pointer; }
        .bee-export-btn:hover { background: #1E3F56; }
        .bee-export-btn-honey { background: #F5B942; color: #0D1E2A; }
        .bee-export-btn-honey:hover { background: #F8CB6E; }
        .bee-pnl-card { background: linear-gradient(135deg, #142B3B 0%, #1E3F56 100%); color: #fff; border-radius: 1rem; padding: 1.35rem 1.5rem; margin-bottom: 1.35rem; box-shadow: 0 8px 24px -10px rgba(20,43,59,0.4); }
        .bee-pnl-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 0.9rem; margin-top: 1rem; }
        .bee-pnl-box { background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); border-radius: 0.75rem; padding: 0.85rem 1rem; }
        .bee-pnl-lbl { font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #cbd5e1; }
        .bee-pnl-val { font-family: 'Saira', sans-serif; font-size: 1.3rem; font-weight: 800; margin-top: 0.25rem; }
        .bee-report-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
        .bee-report-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 0.875rem; padding: 1.1rem 1.25rem; box-shadow: 0 2px 8px -4px rgba(20,43,59,0.08); }
        .bee-report-label { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
        .bee-report-val { font-family: 'Saira', sans-serif; font-size: 1.45rem; font-weight: 800; color: #142B3B; margin-top: 0.3rem; }
        .bee-report-section { background: #fff; border: 1px solid #e2e8f0; border-radius: 0.875rem; overflow: hidden; margin-bottom: 1.4rem; }
        .bee-report-section-head { padding: 0.9rem 1.25rem; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; background: #f8fafc; }
        .bee-report-section-title { font-family: 'Saira', sans-serif; font-weight: 700; font-size: 0.96rem; color: #142B3B; }
        .bee-report-table { width: 100%; border-collapse: collapse; font-size: 0.84rem; }
        .bee-report-table th { text-align: left; padding: 0.75rem 1.25rem; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; border-bottom: 1px solid #e2e8f0; }
        .bee-report-table td { padding: 0.75rem 1.25rem; border-bottom: 1px solid #f1f5f9; color: #142B3B; }
        @media print { .bee-filter-bar, .bee-export-bar, .fi-sidebar, .fi-topbar { display: none !important; } }
    </style>

    {{-- Period Filter Toolbar --}}
    <div class="bee-filter-bar">
        <div class="bee-pills">
            @foreach (['all' => 'All Time', 'today' => 'Today', 'week' => 'This Week', 'month' => 'This Month', 'year' => 'This Year', 'custom' => 'Custom Range'] as $key => $label)
                <button
                    type="button"
                    wire:click="setPeriod('{{ $key }}')"
                    class="bee-pill {{ $this->period === $key ? 'active' : '' }}"
                >
                    {{ $label }}
                </button>
            @endforeach
        </div>

        @if ($this->period === 'custom')
            <div class="bee-dates">
                <span>From:</span>
                <input type="date" wire:model.live="customFrom" />
                <span>To:</span>
                <input type="date" wire:model.live="customTo" />
            </div>
        @else
            <div style="font-size: 0.78rem; font-weight: 700; color: #64748b;">
                Showing: <strong style="color: #142B3B;">{{ $data['range_label'] }}</strong>
            </div>
        @endif
    </div>

    {{-- Export Actions --}}
    <div class="bee-export-bar">
        <a href="{{ route('distributor.reports.pdf', $queryParams) }}" class="bee-export-btn bee-export-btn-honey">
            Download PDF Report ({{ $data['range_label'] }})
        </a>
        <a href="{{ route('distributor.reports.export', array_merge(['type' => 'sales'], $queryParams)) }}" class="bee-export-btn">
            Sales CSV / Excel
        </a>
        <a href="{{ route('distributor.reports.export', ['type' => 'outstanding-credit']) }}" class="bee-export-btn">
            Outstanding Credit CSV
        </a>
        <a href="{{ route('distributor.reports.export', ['type' => 'stock']) }}" class="bee-export-btn">
            Stock Valuation CSV
        </a>
    </div>

    {{-- Distributor Profit & Loss Statement --}}
    <div class="bee-pnl-card">
        <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem;">
            <div>
                <div style="font-size: 0.7rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #F5B942;">
                    Distributor Profit &amp; Loss Statement
                </div>
                <div style="font-family: 'Saira', sans-serif; font-size: 1.25rem; font-weight: 800; margin-top: 2px;">
                    {{ $data['range_label'] }} &bull; {{ $m['orders_count'] }} Wholesale Order(s)
                </div>
            </div>
            <div style="background: {{ $m['gross_profit'] >= 0 ? 'rgba(16,185,129,0.2)' : 'rgba(244,63,94,0.22)' }}; border: 1px solid {{ $m['gross_profit'] >= 0 ? '#34d399' : '#fb7185' }}; padding: 0.45rem 0.95rem; border-radius: 999px; font-family: 'Saira', sans-serif; font-size: 0.84rem; font-weight: 800; color: {{ $m['gross_profit'] >= 0 ? '#6ee7b7' : '#fda4af' }};">
                {{ $m['gross_profit'] >= 0 ? 'PROFIT' : 'LOSS' }}: LKR {{ number_format($m['gross_profit'], 2) }} ({{ $m['gross_margin_pct'] }}% Margin)
            </div>
        </div>

        <div class="bee-pnl-grid">
            <div class="bee-pnl-box">
                <div class="bee-pnl-lbl">Wholesale Sales Revenue</div>
                <div class="bee-pnl-val" style="color: #ffffff;">LKR {{ number_format($m['sales_revenue'], 2) }}</div>
            </div>
            <div class="bee-pnl-box">
                <div class="bee-pnl-lbl">Estimated COGS (GRN Cost)</div>
                <div class="bee-pnl-val" style="color: #fde68a;">LKR {{ number_format($m['estimated_cogs'], 2) }}</div>
            </div>
            <div class="bee-pnl-box">
                <div class="bee-pnl-lbl">Est. Gross Profit / Loss</div>
                <div class="bee-pnl-val" style="color: {{ $m['gross_profit'] >= 0 ? '#6ee7b7' : '#fda4af' }};">
                    LKR {{ number_format($m['gross_profit'], 2) }}
                </div>
            </div>
            <div class="bee-pnl-box">
                <div class="bee-pnl-lbl">Shop Collections vs Supplier Paid</div>
                <div class="bee-pnl-val" style="color: #F5B942;">LKR {{ number_format($m['net_cash_flow'], 2) }}</div>
                <div style="font-size: 0.68rem; color: #cbd5e1; margin-top: 2px;">
                    In: {{ number_format($m['shop_collections'], 0) }} &bull; Out: {{ number_format($m['supplier_paid'], 0) }}
                </div>
            </div>
        </div>
    </div>

    {{-- Snapshot KPIs --}}
    <div class="bee-report-grid">
        <div class="bee-report-card">
            <div class="bee-report-label">Today's Sales</div>
            <div class="bee-report-val">LKR {{ number_format($m['today_sales'], 2) }}</div>
        </div>
        <div class="bee-report-card">
            <div class="bee-report-label">GRN Stock Purchases ({{ $data['range_label'] }})</div>
            <div class="bee-report-val">LKR {{ number_format($m['grn_spend'], 2) }}</div>
        </div>
        <div class="bee-report-card">
            <div class="bee-report-label">Outstanding Shop Credit</div>
            <div class="bee-report-val" style="color: #b45309;">LKR {{ number_format($m['outstanding_credit'], 2) }}</div>
        </div>
        <div class="bee-report-card">
            <div class="bee-report-label">Payable to Suppliers</div>
            <div class="bee-report-val" style="color: #be123c;">LKR {{ number_format($m['supplier_payables'], 2) }}</div>
        </div>
        <div class="bee-report-card">
            <div class="bee-report-label">Current Stock Valuation</div>
            <div class="bee-report-val" style="color: #047857;">LKR {{ number_format($m['stock_valuation'], 2) }}</div>
        </div>
    </div>

    {{-- Top-Selling Products --}}
    <div class="bee-report-section">
        <div class="bee-report-section-head">
            <div class="bee-report-section-title">Top-Selling Products ({{ $data['range_label'] }})</div>
        </div>
        <table class="bee-report-table">
            <thead>
                <tr>
                    <th>Product</th>
                    <th>Total Units Sold</th>
                    <th>Total Revenue</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($topProducts as $item)
                    <tr>
                        <td style="font-weight: 600;">{{ $item->product_name }}</td>
                        <td>{{ rtrim(rtrim(number_format((float) $item->total_qty, 2), '0'), '.') }}</td>
                        <td style="font-weight: 700;">LKR {{ number_format((float) $item->total_revenue, 2) }}</td>
                    </tr>
                @empty
                    <tr><td colspan="3" style="text-align:center; color:#64748b;">No sales data recorded in this period.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>

    {{-- Outstanding Credit Report --}}
    <div class="bee-report-section">
        <div class="bee-report-section-head">
            <div class="bee-report-section-title">Outstanding Credit by Retail Shop</div>
        </div>
        <table class="bee-report-table">
            <thead>
                <tr>
                    <th>Shop Name</th>
                    <th>Owner / Contact</th>
                    <th>Credit Limit</th>
                    <th>Outstanding Balance</th>
                    <th>Available Credit</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($creditShops as $shop)
                    <tr>
                        <td style="font-weight: 600;">{{ $shop->shop_name }}</td>
                        <td>{{ $shop->owner_name }} &bull; {{ $shop->contact_no }}</td>
                        <td>LKR {{ number_format((float) $shop->credit_limit, 2) }}</td>
                        <td style="font-weight: 700; color: {{ (float) $shop->credit_balance > 0 ? '#b45309' : '#047857' }};">
                            LKR {{ number_format((float) $shop->credit_balance, 2) }}
                        </td>
                        <td>LKR {{ number_format($shop->available_credit, 2) }}</td>
                    </tr>
                @empty
                    <tr><td colspan="5" style="text-align:center; color:#64748b;">No retail shops registered yet.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>

    {{-- Supplier Payables (Unpaid / Partial GRNs) --}}
    <div class="bee-report-section">
        <div class="bee-report-section-head">
            <div class="bee-report-section-title">Supplier Payables (Unpaid &amp; Partial GRNs)</div>
        </div>
        <table class="bee-report-table">
            <thead>
                <tr>
                    <th>GRN Invoice</th>
                    <th>Supplier</th>
                    <th>Received Date</th>
                    <th>GRN Total</th>
                    <th>Paid</th>
                    <th>Balance Due</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($unpaidGrns as $grn)
                    <tr>
                        <td style="font-weight: 600;">{{ $grn->grn_invoice_no }}</td>
                        <td>{{ $grn->supplier?->name }}</td>
                        <td>{{ $grn->received_date?->format('M d, Y') }}</td>
                        <td>LKR {{ number_format((float) $grn->total_amount, 2) }}</td>
                        <td style="color: #047857;">LKR {{ number_format((float) $grn->paid_amount, 2) }}</td>
                        <td style="font-weight: 700; color: #be123c;">LKR {{ number_format($grn->balance_due, 2) }}</td>
                    </tr>
                @empty
                    <tr><td colspan="6" style="text-align:center; color:#047857;">All supplier GRNs are fully paid.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>

    {{-- Low Stock Alerts --}}
    <div class="bee-report-section">
        <div class="bee-report-section-head">
            <div class="bee-report-section-title">Low Stock Alert Products</div>
        </div>
        <table class="bee-report-table">
            <thead>
                <tr>
                    <th>Product</th>
                    <th>Code / Barcode</th>
                    <th>Available Stock</th>
                    <th>Reorder Level</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($lowStock as $prod)
                    <tr>
                        <td style="font-weight: 600;">{{ $prod->name }}</td>
                        <td>{{ $prod->product_code ?: $prod->barcode }}</td>
                        <td style="font-weight: 700; color: #be123c;">
                            {{ rtrim(rtrim(number_format((float) $prod->stock_quantity, 2), '0'), '.') }} {{ $prod->measurement?->symbol }}
                        </td>
                        <td>{{ rtrim(rtrim(number_format((float) $prod->reorder_level, 2), '0'), '.') }}</td>
                    </tr>
                @empty
                    <tr><td colspan="4" style="text-align:center; color:#047857;">All products are above reorder levels.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>
</x-filament-panels::page>
