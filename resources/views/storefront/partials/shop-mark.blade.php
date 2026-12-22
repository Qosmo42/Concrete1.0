@if ($shop->logo)
    <img src="{{ \Illuminate\Support\Facades\Storage::disk('public')->url($shop->logo) }}" alt="" class="h-full w-full object-cover">
@else
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="h-3/5 w-3/5">
        <path d="M3 9l2-5h14l2 5M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0V9zm2 5v6h14v-6m-9 6v-4h4v4"/>
    </svg>
@endif
