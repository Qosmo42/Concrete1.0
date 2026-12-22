@component('layouts.storefront', ['judul' => $shop->nama_toko])
    <nav aria-label="Jejak navigasi" class="mb-5 text-sm text-muted">
        <ol class="flex min-w-0 items-center gap-2">
            <li><a href="{{ route('storefront.home') }}#katalog" class="hover:text-primary hover:underline">Katalog</a></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" class="min-w-0 truncate">{{ $shop->nama_toko }}</li>
        </ol>
    </nav>

    <section aria-labelledby="judul-toko" class="rounded-md border border-border bg-white p-4 sm:p-6">
        <div class="flex items-start gap-4">
            <div class="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-md bg-surface text-muted sm:h-16 sm:w-16">
                @include('storefront.partials.shop-mark', ['shop' => $shop])
            </div>
            <div class="min-w-0">
                <h1 id="judul-toko" class="break-words text-2xl font-bold tracking-tight sm:text-3xl">{{ $shop->nama_toko }}</h1>
                @if ($shop->alamat)
                    <p class="mt-1 break-words text-sm text-muted">{{ $shop->alamat }}</p>
                @endif
            </div>
        </div>
        @if ($shop->deskripsi)
            <p class="mt-4 max-w-prose whitespace-pre-line break-words text-sm leading-relaxed">{{ $shop->deskripsi }}</p>
        @endif
    </section>

    <section id="katalog" class="mt-7 scroll-mt-6 md:scroll-mt-36" aria-labelledby="judul-produk-toko">
        <div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="judul-produk-toko" class="text-xl font-semibold sm:text-2xl">Produk toko</h2>
            <p class="text-sm tabular-nums text-muted">{{ $products->total() }} produk</p>
        </div>
        @include('storefront.product-grid')
    </section>
@endcomponent
