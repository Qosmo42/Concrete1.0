@php
    $user = auth()->user();
    $avatarUrl = $user?->getFilamentAvatarUrl();
    $totalDistributors = \App\Models\Distributor::count();
    $pendingSubmissions = \App\Models\OnboardingSubmission::where('status', \App\Models\OnboardingSubmission::STATUS_PENDING)->count();
@endphp

<div style="overflow: hidden; border-radius: 1rem; border: 1px solid rgba(20,43,59,0.12); background: linear-gradient(135deg, #142B3B 0%, #1E3F56 100%); color: #ffffff; box-shadow: 0 12px 30px -12px rgba(20,43,59,0.28);">
    <div style="height: 4px; background: linear-gradient(90deg, #F5B942, #F8CB6E, #D99C24);"></div>
    <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1.25rem; padding: 1.4rem 1.6rem;">
        <div style="display: flex; align-items: center; gap: 1rem; min-width: 0;">
            @if ($avatarUrl)
                <img
                    src="{{ $avatarUrl }}"
                    alt="{{ $user->name }}"
                    style="height: 4rem; width: 4rem; border-radius: 9999px; border: 3px solid #F5B942; object-fit: cover; background: #ffffff; flex-shrink: 0;"
                />
            @else
                <div style="height: 4rem; width: 4rem; border-radius: 9999px; border: 3px solid #F5B942; background: #0D1E2A; color: #F5B942; display: flex; align-items: center; justify-content: center; font-family: 'Saira', sans-serif; font-weight: 800; font-size: 1.35rem; flex-shrink: 0;">
                    {{ strtoupper(mb_substr($user?->name ?? 'SA', 0, 2)) }}
                </div>
            @endif

            <div style="min-width: 0;">
                <div style="display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap;">
                    <span style="font-family: 'Saira', sans-serif; font-size: 1.35rem; font-weight: 800; line-height: 1.2;">
                        {{ $user?->name }}
                    </span>
                    <span style="display: inline-flex; align-items: center; border-radius: 9999px; background: #F5B942; color: #0D1E2A; padding: 0.15rem 0.65rem; font-family: 'Saira', sans-serif; font-size: 0.7rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em;">
                        Super Admin
                    </span>
                </div>
                <div style="margin-top: 4px; font-size: 0.82rem; color: rgba(234,240,243,0.85);">
                    {{ $user?->email }}
                    @if (filled($user?->phone))
                        &nbsp;&bull;&nbsp; {{ $user->phone }}
                    @endif
                </div>
            </div>
        </div>

        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem;">
            <div style="border-radius: 0.75rem; background: rgba(255,255,255,0.1); padding: 0.55rem 0.9rem; text-align: center; min-width: 115px;">
                <div style="font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.05em; color: rgba(234,240,243,0.75);">Distributors</div>
                <div style="font-family: 'Saira', sans-serif; font-size: 1.2rem; font-weight: 800; color: #F5B942;">{{ $totalDistributors }}</div>
            </div>
            <div style="border-radius: 0.75rem; background: rgba(255,255,255,0.1); padding: 0.55rem 0.9rem; text-align: center; min-width: 115px;">
                <div style="font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.05em; color: rgba(234,240,243,0.75);">Pending Requests</div>
                <div style="font-family: 'Saira', sans-serif; font-size: 1.2rem; font-weight: 800; color: #ffffff;">{{ $pendingSubmissions }}</div>
            </div>
        </div>
    </div>
</div>
