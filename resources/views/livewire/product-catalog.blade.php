<div class="flex-1">
    @include('storefront.partials.header', ['catalogSearch' => true])

    <main id="konten-utama" tabindex="-1" class="mx-auto w-full max-w-7xl px-4 pb-8 pt-4 sm:px-6 sm:pt-6">
        @include('storefront.partials.flash')
        <nav aria-label="Kategori produk" class="mb-6 border-b border-border">
            <ul class="flex gap-x-5 overflow-x-auto px-1 sm:gap-x-7">
                <li class="shrink-0">
                    <a href="{{ route('storefront.home') }}#katalog" wire:click.prevent="$set('category', '')" @if ($category === '') aria-current="true" @endif class="block border-b-2 border-transparent px-1 py-3 text-sm font-medium text-muted hover:text-primary focus-visible:-outline-offset-2 aria-[current=true]:border-primary aria-[current=true]:text-primary">Semua kategori</a>
                </li>
                @foreach ($categories as $option)
                    <li class="shrink-0" wire:key="kategori-{{ $option->slug }}">
                        <a href="{{ route('storefront.home', ['kategori' => $option->slug]) }}#katalog" wire:click.prevent="$set('category', @js($option->slug))" @if ($category === $option->slug) aria-current="true" @endif class="block border-b-2 border-transparent px-1 py-3 text-sm font-medium text-muted hover:text-primary focus-visible:-outline-offset-2 aria-[current=true]:border-primary aria-[current=true]:text-primary">{{ $option->nama_kategori }}</a>
                    </li>
                @endforeach
            </ul>
        </nav>

        <section id="katalog" aria-labelledby="judul-katalog" class="scroll-mt-6 md:scroll-mt-36">
            <div class="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h1 id="judul-katalog" class="text-2xl font-bold tracking-tight sm:text-3xl">{{ $categories->firstWhere('slug', $category)?->nama_kategori ?? 'Katalog produk' }}</h1>
                <p class="text-sm tabular-nums text-muted" aria-live="polite">{{ $products->total() }} produk</p>
            </div>

            <fieldset class="mb-5 grid max-w-md grid-cols-2 gap-x-3">
                <legend class="mb-1.5 text-sm font-medium">Harga (Rp)</legend>
                <x-input name="minPrice" type="number" min="0" step="any" aria-label="Harga minimum dalam rupiah" placeholder="Minimum" wire:model.live="minPrice" />
                <x-input name="maxPrice" type="number" min="0" step="any" aria-label="Harga maksimum dalam rupiah" placeholder="Maksimum" wire:model.live="maxPrice" />
            </fieldset>

            @include('storefront.product-grid')
        </section>
    </main>
</div>
