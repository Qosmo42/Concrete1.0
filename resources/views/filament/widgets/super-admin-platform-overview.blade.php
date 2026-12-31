<x-filament-widgets::widget>
    @php
        $d = $this->getOverviewData();
        $maxVal = $d['max_val'];
    @endphp

    <style>
        .sa-bar { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-bottom: 1.15rem; }
        .sa-btn { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.52rem 0.95rem; border-radius: 0.7rem; font-family: 'Saira', sans-serif; font-size: 0.78rem; font-weight: 800; text-decoration: none; border: 1px solid #dce5ea; background: #fff; color: #142B3B; }
        .sa-btn-navy { background: #142B3B; color: #fff; border-color: #142B3B; }
        .sa-btn-honey { background: #F5B942; color: #0D1E2A; border-color: #D99C24; }
        .sa-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 1.15rem; }
        .sa-col-7 { grid-column: span 7 / span 7; }
        .sa-col-5 { grid-column: span 5 / span 5; }
        .sa-col-12 { grid-column: span 12 / span 12; }
        @media (max-width: 1024px) { .sa-col-7, .sa-col-5 { grid-column: span 12 / span 12; } }
        .sa-card { background: #fff; border: 1px solid #dce5ea; border-radius: 0.95rem; overflow: hidden; box-shadow: 0 2px 10px -6px rgba(20,43,59,0.12); }
        .sa-head { display: flex; justify-content: space-between; align-items: center; padding: 0.85rem 1.15rem; border-bottom: 1px solid #e2e8f0; background: #f8fafc; }
        .sa-title { font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: #142B3B; }
        .sa-link { font-family: 'Saira', sans-serif; font-size: 0.75rem; font-weight: 700; color: #142B3B; text-decoration: none; }
        .sa-chart { display: grid; grid-template-columns: repeat(7, 1fr); gap: 0.5rem; align-items: end; height: 155px; padding: 1rem 1.15rem 0.5rem; }
        .sa-day { display: flex; flex-direction: column; align-items: center; height: 100%; justify-content: flex-end; }
        .sa-bars { display: flex; align-items: flex-end; justify-content: center; gap: 4px; width: 100%; max-width: 36px; height: 102px; }
        .sa-b-navy { width: 50%; background: #142B3B; border-radius: 5px 5px 0 0; }
        .sa-b-honey { width: 50%; background: #F5B942; border-radius: 5px 5px 0 0; }
        .sa-day-lbl { margin-top: 6px; font-size: 0.68rem; font-weight: 600; color: #64748b; }
        .sa-strip { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5rem; margin: 0.75rem 1.15rem 1.1rem; padding: 0.7rem; background: #F4F7F9; border-radius: 0.75rem; text-align: center; }
        .sa-tbl { width: 100%; border-collapse: collapse; font-size: 0.78rem; }
        .sa-tbl th { text-align: left; padding: 0.6rem 1rem; font-size: 0.66rem; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #e2e8f0; }
        .sa-tbl td { padding: 0.65rem 1rem; border-bottom: 1px solid #f1f5f9; color: #142B3B; }
        .sa-num { text-align: right; white-space: nowrap; }
    </style>

    {{-- Quick Action Strip --}}
    <div class="sa-bar">
        <a href="{{ $d['urls']['dist_analytics'] }}" class="sa-btn sa-btn-honey">Distributor Analytics &amp; P&amp;L</a>
        <a href="{{ $d['urls']['shop_analytics'] }}" class="sa-btn sa-btn-navy">Shop Analytics &amp; P&amp;L</a>
        <a href="{{ $d['urls']['orders'] }}" class="sa-btn">All Wholesale Orders</a>
        <a href="{{ $d['urls']['submissions'] }}" class="sa-btn">
            Onboarding Submissions
            @if ($d['pending_submissions'] > 0)
                <span style="background: #F5B942; color: #0D1E2A; border-radius: 999px; padding: 1px 7px; font-size: 0.68rem;">{{ $d['pending_submissions'] }}</span>
            @endif
        </a>
    </div>

    <div class="sa-grid">
        {{-- Left 7 cols: Last 7 Days Platform Activity Chart --}}
        <div class="sa-card sa-col-7">
            <div class="sa-head">
                <div>
                    <div class="sa-title">Last 7 Days Platform Activity</div>
                    <div style="font-size: 0.72rem; color: #64748b;">Wholesale Orders (Navy) vs Retail POS Sales (Honey)</div>
                </div>
                <a href="{{ $d['urls']['dist_analytics'] }}" class="sa-link">Full Report &rarr;</a>
            </div>

            <div class="sa-chart">
                @foreach ($d['trend'] as $day)
                    @php
                        $wPct = max($day['wholesale'] > 0 ? 12 : 4, (int) round(($day['wholesale'] / $maxVal) * 100));
                        $pPct = $day['pos'] > 0 ? max(8, (int) round(($day['pos'] / $maxVal) * 100)) : 4;
                    @endphp
                    <div class="sa-day" title="{{ $day['label'] }}: Wholesale LKR {{ number_format($day['wholesale'], 2) }} | POS LKR {{ number_format($day['pos'], 2) }}">
                        <div style="font-size: 0.62rem; font-weight: 700; color: #475569; margin-bottom: 3px;">
                            {{ number_format(max($day['wholesale'], $day['pos']), 0) }}
                        </div>
                        <div class="sa-bars">
                            <div class="sa-b-navy" style="height: {{ $wPct }}%;"></div>
                            <div class="sa-b-honey" style="height: {{ $pPct }}%;"></div>
                        </div>
                        <div class="sa-day-lbl">{{ $day['label'] }}</div>
                    </div>
                @endforeach
            </div>

            <div class="sa-strip">
                <div>
                    <div style="font-size: 0.64rem; font-weight: 700; text-transform: uppercase; color: #64748b;">Month Wholesale</div>
                    <div style="font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: #142B3B;">LKR {{ number_format($d['month_wholesale'], 2) }}</div>
                </div>
                <div>
                    <div style="font-size: 0.64rem; font-weight: 700; text-transform: uppercase; color: #64748b;">Month Retail POS</div>
                    <div style="font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: #047857;">LKR {{ number_format($d['month_pos'], 2) }}</div>
                </div>
                <div>
                    <div style="font-size: 0.64rem; font-weight: 700; text-transform: uppercase; color: #64748b;">Month GRN Supply</div>
                    <div style="font-family: 'Saira', sans-serif; font-size: 0.92rem; font-weight: 800; color: #b45309;">LKR {{ number_format($d['month_grn'], 2) }}</div>
                </div>
            </div>
        </div>

        {{-- Right 5 cols: Top Distributors Leaderboard --}}
        <div class="sa-card sa-col-5">
            <div class="sa-head">
                <div class="sa-title">Top Distributors</div>
                <a href="{{ $d['urls']['dist_analytics'] }}" class="sa-link">Analyze &rarr;</a>
            </div>
            <table class="sa-tbl">
                <thead>
                    <tr>
                        <th>Distributor</th>
                        <th class="sa-num">Shops</th>
                        <th class="sa-num">Revenue</th>
                        <th></th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($d['top_distributors'] as $dist)
                        <tr>
                            <td>
                                <div style="font-weight: 700;">{{ $dist['name'] }}</div>
                                <div style="font-size: 0.68rem; color: #64748b;">{{ $dist['plan'] }} &bull; {{ $dist['orders_count'] }} orders</div>
                            </td>
                            <td class="sa-num">{{ $dist['shops_count'] }}</td>
                            <td class="sa-num" style="font-weight: 700;">LKR {{ number_format($dist['revenue'], 2) }}</td>
                            <td class="sa-num">
                                <a href="{{ $dist['analytics_url'] }}" style="font-size: 0.7rem; font-weight: 700; color: #142B3B; text-decoration: underline;">P&amp;L</a>
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="4" style="text-align: center; color: #64748b;">No distributors onboarded yet.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>

        {{-- Full-width Bottom Card: Top Retail Shops by POS Sales --}}
        <div class="sa-card sa-col-12">
            <div class="sa-head">
                <div class="sa-title">Top Retail Shops (POS Sales &amp; Profit)</div>
                <a href="{{ $d['urls']['shop_analytics'] }}" class="sa-link">All Shop Analytics &rarr;</a>
            </div>
            <table class="sa-tbl">
                <thead>
                    <tr>
                        <th>Shop</th>
                        <th class="sa-num">Distributors</th>
                        <th class="sa-num">POS Revenue</th>
                        <th class="sa-num">POS Gross Profit</th>
                        <th class="sa-num">Analytics</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($d['top_shops'] as $shop)
                        <tr>
                            <td>
                                <div style="font-weight: 700;">{{ $shop['shop_name'] }}</div>
                                <div style="font-size: 0.68rem; color: #64748b;">Owner: {{ $shop['owner_name'] }}</div>
                            </td>
                            <td class="sa-num">{{ $shop['distributors_count'] }}</td>
                            <td class="sa-num" style="font-weight: 700;">LKR {{ number_format($shop['pos_revenue'], 2) }}</td>
                            <td class="sa-num" style="font-weight: 700; color: #047857;">LKR {{ number_format($shop['pos_profit'], 2) }}</td>
                            <td class="sa-num">
                                <a href="{{ $shop['analytics_url'] }}" style="display: inline-block; padding: 3px 10px; border-radius: 6px; background: #F5B942; color: #0D1E2A; font-family: 'Saira', sans-serif; font-size: 0.7rem; font-weight: 800; text-decoration: none;">
                                    View P&amp;L
                                </a>
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="5" style="text-align: center; color: #64748b;">No retail shops registered yet.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
    </div>
</x-filament-widgets::widget>
