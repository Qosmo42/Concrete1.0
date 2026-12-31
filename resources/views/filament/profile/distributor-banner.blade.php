@php
    $user = auth()->user();
    $isSalesRep = \App\Support\DistributorContext::isSalesRep();
    $salesRep = \App\Support\DistributorContext::currentSalesRep();
    $distributor = \App\Support\DistributorContext::current();

    if ($isSalesRep) {
        $avatarUrl = $user?->getFilamentAvatarUrl();
        $assignedOutCount = \App\Models\Order::forCurrentDistributor()
            ->where('sales_rep_id', $salesRep?->id ?? 0)
            ->where('status', \App\Models\Order::STATUS_OUT_FOR_DELIVERY)
            ->count();
        $deliveredCount = \App\Models\Order::forCurrentDistributor()
            ->where('sales_rep_id', $salesRep?->id ?? 0)
            ->where('status', \App\Models\Order::STATUS_DELIVERED)
            ->count();
    } else {
        $logoUrl = \App\Support\MediaStorage::url($distributor?->business_logo)
            ?? $user?->getFilamentAvatarUrl();
    }
@endphp

<div style="overflow: hidden; border-radius: 1rem; border: 1px solid rgba(20,43,59,0.12); background: linear-gradient(135deg, #142B3B 0%, #1E3F56 100%); color: #ffffff; box-shadow: 0 12px 30px -12px rgba(20,43,59,0.28);">
    <div style="height: 4px; background: linear-gradient(90deg, #F5B942, #F8CB6E, #D99C24);"></div>
    <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1.25rem; padding: 1.4rem 1.6rem;">
        @if ($isSalesRep)
            <div style="display: flex; align-items: center; gap: 1rem; min-width: 0;">
                @if ($avatarUrl)
                    <img
                        src="{{ $avatarUrl }}"
                        alt="{{ $user?->name }}"
                        style="height: 4.25rem; width: 4.25rem; border-radius: 9999px; border: 3px solid #F5B942; object-fit: cover; background: #ffffff; flex-shrink: 0;"
                    />
                @else
                    <div style="height: 4.25rem; width: 4.25rem; border-radius: 9999px; border: 3px solid #F5B942; background: #0D1E2A; color: #F5B942; display: flex; align-items: center; justify-content: center; font-family: 'Saira', sans-serif; font-weight: 800; font-size: 1.35rem; flex-shrink: 0;">
                        {{ strtoupper(mb_substr($user?->name ?? 'SR', 0, 2)) }}
                    </div>
                @endif

                <div style="min-width: 0;">
                    <div style="display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap;">
                        <span style="font-family: 'Saira', sans-serif; font-size: 1.35rem; font-weight: 800; line-height: 1.2;">
                            {{ $user?->name }}
                        </span>
                        <span style="display: inline-flex; align-items: center; border-radius: 9999px; background: #F5B942; color: #0D1E2A; padding: 0.15rem 0.65rem; font-family: 'Saira', sans-serif; font-size: 0.7rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em;">
                            Sales Rep
                        </span>
                        @if ($salesRep?->id_no)
                            <span style="display: inline-flex; align-items: center; border-radius: 9999px; background: rgba(255,255,255,0.14); color: #EAF0F3; padding: 0.15rem 0.6rem; font-size: 0.7rem; font-weight: 600;">
                                ID: {{ $salesRep->id_no }}
                            </span>
                        @endif
                    </div>
                    <div style="margin-top: 4px; font-size: 0.82rem; color: rgba(234,240,243,0.85);">
                        {{ $user?->email }} @if ($salesRep?->phone) &nbsp;&bull;&nbsp; {{ $salesRep->phone }} @endif
                    </div>
                    @if ($distributor)
                        <div style="margin-top: 2px; font-size: 0.75rem; color: rgba(245,185,66,0.92);">
                            Distributor: <strong>{{ $distributor->business_name }}</strong>
                        </div>
                    @endif
                </div>
            </div>

            <div style="display: flex; flex-wrap: wrap; gap: 0.75rem;">
                <div style="border-radius: 0.75rem; background: rgba(255,255,255,0.1); padding: 0.55rem 0.9rem; text-align: center; min-width: 115px;">
                    <div style="font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.05em; color: rgba(234,240,243,0.75);">Out for Delivery</div>
                    <div style="font-family: 'Saira', sans-serif; font-size: 1.15rem; font-weight: 800; color: #F5B942;">
                        {{ $assignedOutCount }}
                    </div>
                </div>
                <div style="border-radius: 0.75rem; background: rgba(255,255,255,0.1); padding: 0.55rem 0.9rem; text-align: center; min-width: 115px;">
                    <div style="font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.05em; color: rgba(234,240,243,0.75);">Delivered</div>
                    <div style="font-family: 'Saira', sans-serif; font-size: 1.15rem; font-weight: 800; color: #ffffff;">
                        {{ $deliveredCount }}
                    </div>
                </div>
            </div>
        @else
            <div style="display: flex; align-items: center; gap: 1rem; min-width: 0;">
                @if ($logoUrl)
                    <img
                        src="{{ $logoUrl }}"
                        alt="{{ $distributor?->business_name ?? $user?->name }}"
                        style="height: 4.25rem; width: 4.25rem; border-radius: 0.875rem; border: 3px solid #F5B942; object-fit: contain; background: #ffffff; padding: 3px; flex-shrink: 0;"
                    />
                @else
                    <div style="height: 4.25rem; width: 4.25rem; border-radius: 0.875rem; border: 3px solid #F5B942; background: #0D1E2A; color: #F5B942; display: flex; align-items: center; justify-content: center; font-family: 'Saira', sans-serif; font-weight: 800; font-size: 1.35rem; flex-shrink: 0;">
                        {{ strtoupper(mb_substr($distributor?->business_name ?? $user?->name ?? 'DT', 0, 2)) }}
                    </div>
                @endif

                <div style="min-width: 0;">
                    <div style="display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap;">
                        <span style="font-family: 'Saira', sans-serif; font-size: 1.35rem; font-weight: 800; line-height: 1.2;">
                            {{ $distributor?->business_name ?? $user?->name }}
                        </span>
                        <span style="display: inline-flex; align-items: center; border-radius: 9999px; background: #F5B942; color: #0D1E2A; padding: 0.15rem 0.65rem; font-family: 'Saira', sans-serif; font-size: 0.7rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em;">
                            Distributor
                        </span>
                        @if ($distributor?->distributor_code)
                            <span style="display: inline-flex; align-items: center; border-radius: 9999px; background: rgba(255,255,255,0.14); color: #EAF0F3; padding: 0.15rem 0.6rem; font-size: 0.7rem; font-weight: 600;">
                                {{ $distributor->distributor_code }}
                            </span>
                        @endif
                    </div>
                    <div style="margin-top: 4px; font-size: 0.82rem; color: rgba(234,240,243,0.85);">
                        Owner: <strong>{{ $distributor?->owner_name ?? $user?->name }}</strong> &nbsp;&bull;&nbsp; {{ $user?->email }}
                    </div>
                    @if ($distributor?->resolved_industry)
                        <div style="margin-top: 2px; font-size: 0.75rem; color: rgba(245,185,66,0.92);">
                            {{ $distributor->resolved_industry }}
                        </div>
                    @endif
                </div>
            </div>

            @if ($distributor)
                <div style="display: flex; flex-wrap: wrap; gap: 0.75rem;">
                    <div style="border-radius: 0.75rem; background: rgba(255,255,255,0.1); padding: 0.55rem 0.9rem; text-align: center; min-width: 115px;">
                        <div style="font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.05em; color: rgba(234,240,243,0.75);">Plan</div>
                        <div style="font-family: 'Saira', sans-serif; font-size: 1.05rem; font-weight: 800; color: #F5B942;">
                            {{ $distributor->subscription_plan }}
                        </div>
                    </div>
                    <div style="border-radius: 0.75rem; background: rgba(255,255,255,0.1); padding: 0.55rem 0.9rem; text-align: center; min-width: 125px;">
                        <div style="font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.05em; color: rgba(234,240,243,0.75);">Valid Until</div>
                        <div style="font-family: 'Saira', sans-serif; font-size: 0.98rem; font-weight: 700; color: #ffffff;">
                            {{ $distributor->subscription_expires_at?->format('M d, Y') ?? 'Active' }}
                        </div>
                    </div>
                </div>
            @endif
        @endif
    </div>
</div>
