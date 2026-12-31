<x-filament-widgets::widget>
    @php
        $d = $this->getPerformanceData();
        $maxVal = $d['max_val'];
        $fmtQty = fn ($val) => rtrim(rtrim(number_format((float) $val, 2, '.', ''), '0'), '.');
    @endphp

    <style>
        .dp-bar { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-bottom: 1.15rem; }
        .dp-btn { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.5rem 0.9rem; border-radius: 0.7rem; font-family: 'Saira', sans-serif; font-size: 0.78rem; font-weight: 800; text-decoration: none; border: 1px solid #dce5ea; background: #fff; color: #142B3B; }
        .dp-btn-navy { background: #142B3B; color: #fff; border-color: #142B3B; }
        .dp-btn-honey { background: #F5B942; color: #0D1E2A; border-color: #D99C24; }
        .dp-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 1.15rem; }
        .dp-col-7 { grid-column: span 7 / span 7; }
        .dp-col-5 { grid-column: span 5 / span 5; }
        .dp-col-6 { grid-column: span 6 / span 6; }
        @media (max-width: 1024px) { .dp-col-7, .dp-col-5, .dp-col-6 { grid-column: span 12 / span 12; } }
        .dp-card { background: #fff; border: 1px solid #dce5ea; border-radius: 0.95rem; overflow: hidden; box-shadow: 0 2px 10px -6px rgba(20,43,59,0.12); }
        .dp-head { display: flex; justify-content: space-between; align-items: center; padding: 0.85rem 1.15rem; border-bottom: 1px solid #e2e8f0; background: #f8fafc; }
        .dp-title { font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: #142B3B; }
        .dp-link { font-family: 'Saira', sans-serif; font-size: 0.75rem; font-weight: 700; color: #142B3B; text-decoration: none; }
        .dp-chart { display: grid; grid-template-columns: repeat(7, 1fr); gap: 0.5rem; align-items: end; height: 155px; padding: 1rem 1.15rem 0.5rem; }
        .dp-day { display: flex; flex-direction: column; align-items: center; height: 100%; justify-content: flex-end; }
        .dp-bars { display: flex; align-items: flex-end; justify-content: center; gap: 4px; width: 100%; max-width: 36px; height: 102px; }
        .dp-b-navy { width: 50%; background: #142B3B; border-radius: 5px 5px 0 0; }
        .dp-b-honey { width: 50%; background: #F5B942; border-radius: 5px 5px 0 0; }
        .dp-day-lbl { margin-top: 6px; font-size: 0.68rem; font-weight: 600; color: #64748b; }
        .dp-strip { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5rem; margin: 0.75rem 1.15rem 1.1rem; padding: 0.7rem; background: #F4F7F9; border-radius: 0.75rem; text-align: center; }
        .dp-tbl { width: 100%; border-collapse: collapse; font-size: 0.78rem; }
        .dp-tbl th { text-align: left; padding: 0.6rem 1rem; font-size: 0.66rem; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #e2e8f0; }
        .dp-tbl td { padding: 0.65rem 1rem; border-bottom: 1px solid #f1f5f9; color: #142B3B; }
        .dp-num { text-align: right; white-space: nowrap; }
    </style>

    {{-- Quick Action Strip --}}
    <div class="dp-bar">
        <a href="{{ $d['urls']['direct_grn'] }}" class="dp-btn dp-btn-honey">+ Direct GRN</a>
        <a href="{{ $d['urls']['new_po'] }}" class="dp-btn dp-btn-navy">+ New Purchase Order</a>
        <a href="{{ $d['urls']['new_order'] }}" class="dp-btn">+ Create Shop Order</a>
        <a href="{{ $d['urls']['shop_payments'] }}" class="dp-btn">Shop Payments</a>
        <a href="{{ $d['urls']['supplier_payments'] }}" class="dp-btn">Supplier Payments</a>
        <a href="{{ $d['urls']['reports'] }}" class="dp-btn">Reports &amp; Exports</a>
    </div>

    <div class="dp-grid">
        {{-- Left 7 cols: Last 7 Days Orders vs Collections --}}
        <div class="dp-card dp-col-7">
            <div class="dp-head">
                <div>
                    <div class="dp-title">Last 7 Days Sales &amp; Collections</div>
                    <div style="font-size: 0.72rem; color: #64748b;">Wholesale Orders (Navy) vs Shop Payments Collected (Honey)</div>
                </div>
                <a href="{{ $d['urls']['reports'] }}" class="dp-link">Full Reports &rarr;</a>
            </div>

            <div class="dp-chart">
                @foreach ($d['trend'] as $day)
                    @php
                        $oPct = max($day['orders'] > 0 ? 12 : 4, (int) round(($day['orders'] / $maxVal) * 100));
                        $cPct = $day['collected'] > 0 ? max(8, (int) round(($day['collected'] / $maxVal) * 100)) : 4;
                    @endphp
                    <div class="dp-day" title="{{ $day['label'] }}: Orders LKR {{ number_format($day['orders'], 2) }} | Collected LKR {{ number_format($day['collected'], 2) }}">
                        <div style="font-size: 0.62rem; font-weight: 700; color: #475569; margin-bottom: 3px;">
                            {{ number_format(max($day['orders'], $day['collected']), 0) }}
                        </div>
                        <div class="dp-bars">
                            <div class="dp-b-navy" style="height: {{ $oPct }}%;"></div>
                            <div class="dp-b-honey" style="height: {{ $cPct }}%;"></div>
                        </div>
                        <div class="dp-day-lbl">{{ $day['label'] }}</div>
                    </div>
                @endforeach
            </div>

            <div class="dp-strip">
                <div>
                    <div style="font-size: 0.64rem; font-weight: 700; text-transform: uppercase; color: #64748b;">Month Collected</div>
                    <div style="font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: #047857;">LKR {{ number_format($d['month_collected'], 2) }}</div>
                </div>
                <div>
                    <div style="font-size: 0.64rem; font-weight: 700; text-transform: uppercase; color: #64748b;">Month GRN Spend</div>
                    <div style="font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: #142B3B;">LKR {{ number_format($d['month_grn_spend'], 2) }}</div>
                </div>
                <div>
                    <div style="font-size: 0.64rem; font-weight: 700; text-transform: uppercase; color: #64748b;">Pending Orders</div>
                    <div style="font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: {{ $d['pending_orders_count'] > 0 ? '#b45309' : '#047857' }};">{{ $d['pending_orders_count'] }}</div>
                </div>
            </div>
        </div>

        {{-- Right 5 cols: Top-Selling Products (30 Days) --}}
        <div class="dp-card dp-col-5">
            <div class="dp-head">
                <div class="dp-title">Top-Selling Products (30 Days)</div>
                <a href="{{ $d['urls']['reports'] }}" class="dp-link">All &rarr;</a>
            </div>
            <table class="dp-tbl">
                <thead>
                    <tr>
                        <th>Product</th>
                        <th class="dp-num">Qty</th>
                        <th class="dp-num">Revenue</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($d['top_products'] as $p)
                        <tr>
                            <td style="font-weight: 700;">{{ $p->product_name }}</td>
                            <td class="dp-num">{{ $fmtQty($p->total_qty) }}</td>
                            <td class="dp-num" style="font-weight: 700;">LKR {{ number_format((float) $p->total_revenue, 2) }}</td>
                        </tr>
                    @empty
                        <tr><td colspan="3" style="text-align: center; color: #64748b;">No product orders in the last 30 days.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>

        {{-- Bottom Left: Low Stock Restock Watchlist --}}
        <div class="dp-card dp-col-6">
            <div class="dp-head">
                <div class="dp-title">Low Stock Restock Watchlist</div>
                <a href="{{ $d['urls']['stock'] }}" class="dp-link">Stock Overview &rarr;</a>
            </div>
            <table class="dp-tbl">
                <thead>
                    <tr>
                        <th>Product</th>
                        <th class="dp-num">Available</th>
                        <th class="dp-num">Reorder</th>
                        <th class="dp-num">Action</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($d['low_stock_items'] as $item)
                        <tr>
                            <td>
                                <div style="font-weight: 700;">{{ $item->name }}</div>
                                @if ($item->product_code)
                                    <div style="font-size: 0.68rem; color: #64748b;">Code: {{ $item->product_code }}</div>
                                @endif
                            </td>
                            <td class="dp-num" style="font-weight: 800; color: #be123c;">{{ $fmtQty($item->stock_quantity) }}</td>
                            <td class="dp-num">{{ $fmtQty($item->reorder_level) }}</td>
                            <td class="dp-num">
                                <a href="{{ $d['urls']['new_po'] }}" style="font-size: 0.7rem; font-weight: 800; color: #142B3B; background: #F5B942; padding: 2px 8px; border-radius: 6px; text-decoration: none;">+ PO</a>
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="4" style="text-align: center; color: #047857; font-weight: 600;">All warehouse products are above reorder level.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>

        {{-- Bottom Right: Retail Shop Credit Health --}}
        <div class="dp-card dp-col-6">
            <div class="dp-head">
                <div class="dp-title">Retail Shops &amp; Credit Health</div>
                <a href="{{ $d['urls']['shops'] }}" class="dp-link">Manage Shops &rarr;</a>
            </div>
            <table class="dp-tbl">
                <thead>
                    <tr>
                        <th>Shop</th>
                        <th class="dp-num">Orders</th>
                        <th class="dp-num">Credit Used / Limit</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($d['top_shops'] as $s)
                        <tr>
                            <td>
                                <div style="font-weight: 700;">{{ $s->shop_name }}</div>
                                <div style="font-size: 0.68rem; color: #64748b;">{{ $s->owner_name }} &bull; {{ $s->contact_no }}</div>
                            </td>
                            <td class="dp-num">{{ $s->orders_count }}</td>
                            <td class="dp-num">
                                <div style="font-weight: 700; color: {{ (float) $s->credit_balance > 0 ? '#b45309' : '#047857' }};">
                                    LKR {{ number_format((float) $s->credit_balance, 2) }}
                                </div>
                                <div style="font-size: 0.66rem; color: #64748b;">of LKR {{ number_format((float) $s->credit_limit, 2) }}</div>
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="3" style="text-align: center; color: #64748b;">No retail shops added yet.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
    </div>
</x-filament-widgets::widget>
