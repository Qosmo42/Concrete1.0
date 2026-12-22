<a href="{{ route('storefront.cart') }}" class="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium hover:text-primary">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="h-5 w-5"><path d="M3 4h2l2.3 11h11.5l2-8H5.6"/><circle cx="9" cy="19" r="1"/><circle cx="18" cy="19" r="1"/></svg>
    <span class="sr-only sm:not-sr-only">Keranjang</span>
    <span aria-live="polite" class="text-xs tabular-nums text-primary"><span class="sr-only">Jumlah barang: </span>{{ $count }}</span>
</a>
