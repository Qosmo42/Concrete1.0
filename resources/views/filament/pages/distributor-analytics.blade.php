<x-filament-panels::page>
    @php
        $options = $this->getDistributorOptions();
        $data = $this->getAnalyticsData();
        $m = $data['metrics'];
        $fmtQty = fn ($val) => rtrim(rtrim(number_format((float) $val, 2, '.', ''), '0'), '.');
    @endphp

    <style>
        .bee-an-bar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.75rem; background: #fff; border: 1px solid #dce5ea; border-radius: 0.875rem; padding: 1rem 1.2rem; margin-bottom: 1.25rem; }
        .bee-an-field { display: flex; flex-direction: column; gap: 0.25rem; min-width: 190px; }
        .bee-an-label { font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
        .bee-an-input { border: 1px solid #cbd5e1; border-radius: 0.6rem; padding: 0.5rem 0.75rem; font-size: 0.84rem; color: #142B3B; font-weight: 600; background: #f8fafc; }
        .bee-an-periods { display: flex; flex-wrap: wrap; gap: 0.4rem; }
        .bee-an-pill { padding: 0.48rem 0.85rem; border-radius: 0.6rem; font-family: 'Saira', sans-serif; font-size: 0.75rem; font-weight: 700; border: 1px solid #cbd5e1; background: #f8fafc; color: #142B3B; cursor: pointer; }
        .bee-an-pill.active { background: #142B3B; color: #F5B942; border-color: #142B3B; }
        .bee-an-print { background: #F5B942; color: #0D1E2A; border: none; padding: 0.52rem 0.95rem; border-radius: 0.6rem; font-family: 'Saira', sans-serif; font-size: 0.78rem; font-weight: 800; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 0.35rem; }
        .bee-an-print-navy { background: #142B3B; color: #ffffff; }
        .bee-an-actions { margin-left: auto; display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
        .bee-an-banner { background: linear-gradient(135deg, #142B3B, #1E3F56); color: #fff; border-radius: 0.95rem; padding: 1.15rem 1.4rem; margin-bottom: 1.25rem; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; border-bottom: 4px solid #F5B942; }
        .bee-an-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 0.9rem; margin-bottom: 1.25rem; }
        .bee-an-card { background: #fff; border: 1px solid #dce5ea; border-radius: 0.875rem; padding: 1rem 1.15rem; }
        .bee-an-card-lbl { font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
        .bee-an-card-val { font-family: 'Saira', sans-serif; font-size: 1.4rem; font-weight: 800; color: #142B3B; margin-top: 0.3rem; }
        .bee-an-card-sub { font-size: 0.74rem; color: #64748b; margin-top: 0.25rem; }
        .bee-an-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 1.15rem; margin-bottom: 1.25rem; }
        .bee-an-box { background: #fff; border: 1px solid #dce5ea; border-radius: 0.875rem; overflow: hidden; }
        .bee-an-box-head { padding: 0.85rem 1.15rem; background: #f8fafc; border-bottom: 1px solid #e2e8f0; font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: #142B3B; }
        .bee-an-tbl { width: 100%; border-collapse: collapse; font-size: 0.8rem; }
        .bee-an-tbl th { text-align: left; padding: 0.65rem 1rem; font-size: 0.68rem; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #e2e8f0; }
        .bee-an-tbl td { padding: 0.68rem 1rem; border-bottom: 1px solid #f1f5f9; color: #142B3B; }
        .bee-an-num { text-align: right !important; white-space: nowrap; }
        @media print { .bee-an-bar, .fi-sidebar, .fi-topbar { display: none !important; } }
    </style>

    {{-- Filter Toolbar --}}
    <div class="bee-an-bar">
        <div class="bee-an-field" style="min-width: 240px;">
            <label class="bee-an-label">Select Distributor</label>
            <select wire:model.live="distributorId" class="bee-an-input">
                @foreach ($options as $id => $label)
                    <option value="{{ $id }}">{{ $label }}</option>
                @endforeach
            </select>
        </div>

        <div class="bee-an-field">
            <label class="bee-an-label">Analysis Period</label>
            <div class="bee-an-periods">
                @foreach (['all' => 'All Time', 'daily' => 'Daily', 'weekly' => 'Weekly', 'monthly' => 'Monthly', 'annually' => 'Annually', 'custom' => 'Custom Range'] as $key => $lbl)
                    <button type="button" wire:click="$set('period', '{{ $key }}')" class="bee-an-pill {{ $period === $key ? 'active' : '' }}">
                        {{ $lbl }}
                    </button>
                @endforeach
            </div>
        </div>

        @if ($period === 'custom')
            <div class="bee-an-field" style="min-width: 145px;">
                <label class="bee-an-label">From Date</label>
                <input type="date" wire:model.live="dateFrom" class="bee-an-input" />
            </div>
            <div class="bee-an-field" style="min-width: 145px;">
                <label class="bee-an-label">To Date</label>
                <input type="date" wire:model.live="dateTo" class="bee-an-input" />
            </div>
        @endif

        @php
            $pdfParams = array_filter([
                'distributor_id' => $distributorId,
                'period' => $period,
                'from' => $period === 'custom' ? $dateFrom : null,
                'to' => $period === 'custom' ? $dateTo : null,
            ], fn ($v) => $v !== null && $v !== '');
        @endphp

        <div class="bee-an-actions">
            <a href="{{ route('admin.analytics.distributor-pdf', array_merge($pdfParams, ['mode' => 'stream'])) }}" target="_blank" rel="noopener" class="bee-an-print">
                Print / View PDF
            </a>
            <a href="{{ route('admin.analytics.distributor-pdf', array_merge($pdfParams, ['mode' => 'download'])) }}" class="bee-an-print bee-an-print-navy">
                Download PDF
            </a>
        </div>
    </div>

    {{-- Scope Banner --}}
    <div class="bee-an-banner">
        <div>
            <div style="font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; color: #F5B942; font-weight: 700;">
                Distributor Full Analysis &bull; {{ $data['period_label'] }}
            </div>
            <div style="font-family: 'Saira', sans-serif; font-size: 1.35rem; font-weight: 800; margin-top: 2px;">
                {{ $data['selected_distributor']?->business_name ?? 'All Distributors (Platform Overview)' }}
            </div>
            @if ($data['selected_distributor'])
                <div style="font-size: 0.78rem; color: rgba(234,240,243,0.85); margin-top: 2px;">
                    {{ $data['selected_distributor']->distributor_code }} &bull; {{ $data['selected_distributor']->resolved_industry }} &bull; Plan: {{ $data['selected_distributor']->subscription_plan }}
                </div>
            @endif
        </div>
        <div style="text-align: right;">
            <div style="font-size: 0.7rem; text-transform: uppercase; color: rgba(234,240,243,0.75);">
                Estimated Wholesale {{ $m['gross_profit'] >= 0 ? 'Profit' : 'Loss' }}
            </div>
            <div style="font-family: 'Saira', sans-serif; font-size: 1.65rem; font-weight: 800; color: {{ $m['gross_profit'] >= 0 ? '#F5B942' : '#fb7185' }};">
                {{ $m['gross_profit'] >= 0 ? '+' : '' }}LKR {{ number_format($m['gross_profit'], 2) }}
            </div>
            <div style="font-size: 0.74rem; color: rgba(234,240,243,0.85);">
                Margin: {{ $m['profit_margin_pct'] }}%
            </div>
        </div>
    </div>

    {{-- Profit & Loss Statement Summary --}}
    <div class="bee-an-box" style="margin-bottom: 1.25rem;">
        <div class="bee-an-box-head" style="display: flex; justify-content: space-between; align-items: center;">
            <span>Distributor Profit &amp; Loss Statement ({{ $data['period_label'] }})</span>
            <span style="display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 0.72rem; font-weight: 800; background: {{ $m['gross_profit'] >= 0 ? '#ecfdf5' : '#fff1f2' }}; color: {{ $m['gross_profit'] >= 0 ? '#047857' : '#be123c' }};">
                {{ $m['gross_profit'] >= 0 ? 'PROFIT' : 'LOSS' }} ({{ $m['profit_margin_pct'] }}%)
            </span>
        </div>
        <div class="bee-an-grid" style="padding: 1rem 1.15rem; margin-bottom: 0;">
            <div class="bee-an-card" style="background: #f8fafc;">
                <div class="bee-an-card-lbl">Wholesale Sales Revenue</div>
                <div class="bee-an-card-val">LKR {{ number_format($m['wholesale_revenue'], 2) }}</div>
                <div class="bee-an-card-sub">Across {{ $m['total_orders'] }} valid order(s)</div>
            </div>
            <div class="bee-an-card" style="background: #f8fafc;">
                <div class="bee-an-card-lbl">Cost of Goods Sold (Est. GRN Cost)</div>
                <div class="bee-an-card-val" style="color: #be123c;">- LKR {{ number_format($m['estimated_cogs'], 2) }}</div>
                <div class="bee-an-card-sub">Weighted avg GRN batch cost</div>
            </div>
            <div class="bee-an-card" style="background: {{ $m['gross_profit'] >= 0 ? '#ecfdf5' : '#fff1f2' }}; border-color: {{ $m['gross_profit'] >= 0 ? '#a7f3d0' : '#fecdd3' }};">
                <div class="bee-an-card-lbl" style="color: {{ $m['gross_profit'] >= 0 ? '#047857' : '#be123c' }};">
                    Gross {{ $m['gross_profit'] >= 0 ? 'Profit' : 'Loss' }}
                </div>
                <div class="bee-an-card-val" style="color: {{ $m['gross_profit'] >= 0 ? '#047857' : '#be123c' }};">
                    {{ $m['gross_profit'] >= 0 ? '+' : '' }}LKR {{ number_format($m['gross_profit'], 2) }}
                </div>
                <div class="bee-an-card-sub">Gross Margin: {{ $m['profit_margin_pct'] }}%</div>
            </div>
            <div class="bee-an-card" style="background: #f8fafc;">
                <div class="bee-an-card-lbl">Net Cash Flow (In − Out)</div>
                <div class="bee-an-card-val" style="color: {{ $m['net_cash_position'] >= 0 ? '#047857' : '#b45309' }};">
                    {{ $m['net_cash_position'] >= 0 ? '+' : '' }}LKR {{ number_format($m['net_cash_position'], 2) }}
                </div>
                <div class="bee-an-card-sub">Shop Paid − Supplier Paid</div>
            </div>
        </div>
    </div>

    {{-- Row 1: Wholesale Sales & Payments --}}
    <div class="bee-an-grid">
        <div class="bee-an-card">
            <div class="bee-an-card-lbl">Wholesale Orders</div>
            <div class="bee-an-card-val">{{ $m['total_orders'] }}</div>
            <div class="bee-an-card-sub">{{ $m['delivered_orders'] }} delivered &bull; {{ $m['active_orders'] }} active</div>
        </div>
        <div class="bee-an-card">
            <div class="bee-an-card-lbl">COD vs Credit Sales</div>
            <div class="bee-an-card-val" style="font-size: 1.15rem;">COD: LKR {{ number_format($m['cod_revenue'], 2) }}</div>
            <div class="bee-an-card-sub" style="color: #b45309; font-weight: 600;">Credit: LKR {{ number_format($m['credit_revenue'], 2) }}</div>
        </div>
        <div class="bee-an-card">
            <div class="bee-an-card-lbl">Shop Payments Collected</div>
            <div class="bee-an-card-val" style="color: #047857;">LKR {{ number_format($m['payments_approved'], 2) }}</div>
            <div class="bee-an-card-sub">Pending Slips: LKR {{ number_format($m['payments_pending'], 2) }}</div>
        </div>
        <div class="bee-an-card">
            <div class="bee-an-card-lbl">Outstanding Shop Credit</div>
            <div class="bee-an-card-val" style="color: #b45309;">LKR {{ number_format($m['outstanding_credit'], 2) }}</div>
            <div class="bee-an-card-sub">{{ $m['shops_count'] }} shop(s) &bull; Limit: LKR {{ number_format($m['total_credit_limit'], 2) }}</div>
        </div>
    </div>

    {{-- Row 2: GRNs, Supplier Payables & Inventory --}}
    <div class="bee-an-grid">
        <div class="bee-an-card">
            <div class="bee-an-card-lbl">GRN Stock Purchases</div>
            <div class="bee-an-card-val">LKR {{ number_format($m['grn_spend'], 2) }}</div>
            <div class="bee-an-card-sub">{{ $m['grn_count'] }} GRN(s) recorded in period</div>
        </div>
        <div class="bee-an-card">
            <div class="bee-an-card-lbl">Paid vs Payable to Suppliers</div>
            <div class="bee-an-card-val" style="color: #be123c;">LKR {{ number_format($m['supplier_payable'], 2) }}</div>
            <div class="bee-an-card-sub">Paid in period: LKR {{ number_format($m['supplier_paid'], 2) }}</div>
        </div>
        <div class="bee-an-card">
            <div class="bee-an-card-lbl">Live Warehouse Stock</div>
            <div class="bee-an-card-val">{{ $fmtQty($m['total_stock_units']) }} <span style="font-size: 0.78rem; font-weight: 600;">units</span></div>
            <div class="bee-an-card-sub">{{ $m['total_products'] }} products &bull; {{ $m['low_stock_products'] }} low stock</div>
        </div>
        <div class="bee-an-card">
            <div class="bee-an-card-lbl">Current Stock Valuation</div>
            <div class="bee-an-card-val" style="color: #047857;">LKR {{ number_format($m['stock_valuation'], 2) }}</div>
            <div class="bee-an-card-sub">Remaining GRN batch cost value</div>
        </div>
    </div>

    {{-- Row 3: Top Products & Top Ordering Shops --}}
    <div class="bee-an-two">
        <div class="bee-an-box">
            <div class="bee-an-box-head">Top-Selling Products ({{ $data['period_label'] }})</div>
            <table class="bee-an-tbl">
                <thead>
                    <tr>
                        <th>Product</th>
                        <th class="bee-an-num">Qty Sold</th>
                        <th class="bee-an-num">Revenue</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($data['top_products'] as $p)
                        <tr>
                            <td style="font-weight: 600;">{{ $p->product_name }}</td>
                            <td class="bee-an-num">{{ $fmtQty($p->total_qty) }}</td>
                            <td class="bee-an-num" style="font-weight: 700;">LKR {{ number_format((float) $p->total_revenue, 2) }}</td>
                        </tr>
                    @empty
                        <tr><td colspan="3" style="text-align: center; color: #64748b;">No wholesale product sales in this period.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>

        <div class="bee-an-box">
            <div class="bee-an-box-head">Top Ordering Retail Shops ({{ $data['period_label'] }})</div>
            <table class="bee-an-tbl">
                <thead>
                    <tr>
                        <th>Shop</th>
                        <th class="bee-an-num">Orders</th>
                        <th class="bee-an-num">Total Spend</th>
                        <th class="bee-an-num">Credit Due</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($data['top_shops'] as $s)
                        <tr>
                            <td>
                                <div style="font-weight: 600;">{{ $s->shop_name }}</div>
                                <div style="font-size: 0.7rem; color: #64748b;">{{ $s->owner_name }}</div>
                            </td>
                            <td class="bee-an-num">{{ $s->orders_count }}</td>
                            <td class="bee-an-num" style="font-weight: 700;">LKR {{ number_format((float) $s->total_spend, 2) }}</td>
                            <td class="bee-an-num" style="color: {{ (float) $s->credit_balance > 0 ? '#b45309' : '#047857' }}; font-weight: 600;">
                                LKR {{ number_format((float) $s->credit_balance, 2) }}
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="4" style="text-align: center; color: #64748b;">No shop orders in this period.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
    </div>

    {{-- Row 4: Recent GRNs & Recent Orders --}}
    <div class="bee-an-two">
        <div class="bee-an-box">
            <div class="bee-an-box-head">Recent Supplier GRNs</div>
            <table class="bee-an-tbl">
                <thead>
                    <tr>
                        <th>GRN No</th>
                        <th>Distributor / Supplier</th>
                        <th class="bee-an-num">Total</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($data['recent_grns'] as $g)
                        <tr>
                            <td style="font-weight: 700;">{{ $g->grn_invoice_no }}</td>
                            <td>
                                <div style="font-weight: 600;">{{ $g->supplier?->name }}</div>
                                <div style="font-size: 0.7rem; color: #64748b;">{{ $g->distributor?->business_name }} &bull; {{ $g->received_date?->format('M d, Y') }}</div>
                            </td>
                            <td class="bee-an-num" style="font-weight: 700;">LKR {{ number_format((float) $g->total_amount, 2) }}</td>
                            <td style="text-transform: uppercase; font-size: 0.7rem; font-weight: 700;">{{ $g->payment_status ?: 'unpaid' }}</td>
                        </tr>
                    @empty
                        <tr><td colspan="4" style="text-align: center; color: #64748b;">No GRNs in this period.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>

        <div class="bee-an-box">
            <div class="bee-an-box-head">Recent Wholesale Orders</div>
            <table class="bee-an-tbl">
                <thead>
                    <tr>
                        <th>Order No</th>
                        <th>Shop / Distributor</th>
                        <th class="bee-an-num">Total</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($data['recent_orders'] as $o)
                        <tr>
                            <td style="font-weight: 700;">{{ $o->order_number }}</td>
                            <td>
                                <div style="font-weight: 600;">{{ $o->shop?->shop_name }}</div>
                                <div style="font-size: 0.7rem; color: #64748b;">{{ $o->distributor?->business_name }} &bull; {{ strtoupper($o->payment_method) }}</div>
                            </td>
                            <td class="bee-an-num" style="font-weight: 700;">LKR {{ number_format((float) $o->total_amount, 2) }}</td>
                            <td style="text-transform: capitalize; font-size: 0.74rem; font-weight: 600;">{{ str_replace('_', ' ', $o->status) }}</td>
                        </tr>
                    @empty
                        <tr><td colspan="4" style="text-align: center; color: #64748b;">No orders in this period.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
    </div>
</x-filament-panels::page>
