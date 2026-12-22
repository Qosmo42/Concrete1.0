<div class="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 lg:gap-x-5">
    @forelse ($products as $product)
        @php($productShop = $shop ?? $product->toko)
        <article wire:key="produk-{{ $product->id }}" class="flex min-w-0 flex-col rounded-md border border-border bg-white">
            <a href="{{ route('storefront.product', $product->slug) }}" class="group block rounded-t-md">
                <div class="aspect-[4/3] overflow-hidden rounded-t-md border-b border-border bg-surface">
                    @include('storefront.partials.product-media', ['product' => $product, 'alt' => '', 'loading' => $loop->first ? 'eager' : 'lazy', 'cover' => true])
                </div>
                <h2 class="px-3 pt-2.5 text-sm font-medium leading-snug [overflow-wrap:anywhere] group-hover:underline sm:px-4 sm:pt-3 sm:text-base">{{ $product->nama_produk }}</h2>
            </a>
            <div class="mt-auto px-3 pb-3 pt-2 sm:px-4 sm:pb-4">
                @php($pricing = $product->pricing())
                @if ($pricing['discounted'])
                    @if ($pricing['flash_sale'])
                        <p class="mb-1 inline-block rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">Flash sale</p>
                    @endif
                    <p class="text-xs text-muted line-through">{{ \App\Support\Rupiah::format($pricing['original']) }}</p>
                    <p class="break-words text-base font-bold tabular-nums text-red-600 sm:text-lg">{{ \App\Support\Rupiah::format($pricing['price']) }}</p>
                @else
                    <p class="break-words text-base font-bold tabular-nums sm:text-lg">{{ \App\Support\Rupiah::format($pricing['price']) }}</p>
                @endif
                <a href="{{ route('storefront.shop', $productShop->slug) }}" class="mt-1 inline-block max-w-full break-words text-xs text-muted hover:text-primary hover:underline sm:text-sm">{{ $productShop->nama_toko }}</a>
                @if ($product->stok < 1)
                    <p class="mt-1 text-xs font-medium text-muted">Stok habis</p>
                @endif
            </div>
        </article>
    @empty
        <div class="col-span-full rounded-md border border-border bg-white p-5" role="status">
            @isset($shop)
                <p class="font-semibold">Belum ada produk di toko ini.</p>
                <a href="{{ route('storefront.home') }}#katalog" class="mt-2 inline-block text-sm font-medium text-primary underline underline-offset-4">Lihat katalog Rakita</a>
            @else
                <p class="font-semibold">Tidak ada produk yang cocok.</p>
                <p class="mt-1 text-sm text-muted">Coba kata kunci lain atau ubah kategori dan harga.</p>
            @endisset
        </div>
    @endforelse
</div>
@if ($products->hasPages())
    <div class="mt-6">{{ $products->links(data: ['scrollTo' => '#katalog']) }}</div>
@endif
