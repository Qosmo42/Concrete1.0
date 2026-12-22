@if ($product->foto && $product->foto !== 'img-default.jpg')
    <img src="{{ \App\Support\StorefrontProducts::photoUrl($product->foto) }}" alt="{{ $alt }}" loading="{{ $loading }}" @class(['block h-full w-full', 'object-cover' => $cover, 'object-contain' => ! $cover])>
@else
    <div class="grid h-full content-center justify-items-center gap-2 bg-surface p-2 text-center text-muted">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="h-7 w-7"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="9.5" r="1.5"/><path d="m4 17 4-4 3 3 4-5 5 6"/></svg>
        <span class="text-xs">Belum ada foto</span>
    </div>
@endif
