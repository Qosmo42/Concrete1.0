@component('layouts.storefront', ['judul' => $product->nama_produk])
    <nav aria-label="Jejak navigasi" class="mb-5 text-sm text-muted">
        <ol class="flex min-w-0 items-center gap-2">
            <li><a href="{{ route('storefront.home') }}#katalog" class="hover:text-primary hover:underline">Katalog</a></li>
            <li aria-hidden="true">/</li>
            <li><a href="{{ route('storefront.home', ['kategori' => $product->kategori->slug]) }}#katalog" class="hover:text-primary hover:underline">{{ $product->kategori->nama_kategori }}</a></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" class="min-w-0 truncate">{{ $product->nama_produk }}</li>
        </ol>
    </nav>

    <div class="grid items-start gap-5 md:grid-cols-2 lg:gap-8">
        <section aria-label="Galeri {{ $product->nama_produk }}">
            <div class="aspect-[4/3] overflow-hidden rounded-md border border-border bg-white">
                @include('storefront.partials.product-media', ['product' => $product, 'alt' => $product->nama_produk, 'loading' => 'eager', 'cover' => false])
            </div>
            @if ($product->fotoProduk->isNotEmpty())
                <ul class="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5" aria-label="Foto tambahan">
                    @foreach ($product->fotoProduk as $photo)
                        @php($photoUrl = \App\Support\StorefrontProducts::photoUrl($photo->foto))
                        <li>
                            <a href="{{ $photoUrl }}" class="block rounded-md border border-border bg-white hover:border-primary">
                                <img src="{{ $photoUrl }}" alt="{{ $product->nama_produk }}: foto {{ $loop->iteration + 1 }}" loading="lazy" class="aspect-square w-full rounded-md object-cover">
                            </a>
                        </li>
                    @endforeach
                </ul>
            @endif
        </section>

        <section aria-labelledby="judul-produk" class="rounded-md border border-border bg-white p-5 sm:p-6">
            <h1 id="judul-produk" class="break-words text-2xl font-bold tracking-tight sm:text-3xl">{{ $product->nama_produk }}</h1>
            @if ($product->reviews_count)
                <p class="mt-1 text-sm text-muted">{{ number_format($product->reviews_avg_rating, 1) }} / 5 ({{ $product->reviews_count }} ulasan)</p>
            @endif
            @php($pricing = $product->pricing())
            @if ($pricing['discounted'])
                @if ($pricing['flash_sale'])
                    <p class="mt-3 inline-block rounded bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">Flash sale</p>
                @endif
                <p class="mt-1 text-base text-muted line-through">{{ \App\Support\Rupiah::format($pricing['original']) }}</p>
                <p class="text-2xl font-bold tabular-nums text-red-600 sm:text-3xl">{{ \App\Support\Rupiah::format($pricing['price']) }}</p>
            @else
                <p class="mt-3 text-2xl font-bold tabular-nums sm:text-3xl">{{ \App\Support\Rupiah::format($pricing['price']) }}</p>
            @endif

            <dl class="my-5 flex gap-8 border-y border-border py-3 text-sm">
                <div>
                    <dt class="text-muted">Stok</dt>
                    <dd class="mt-1 font-medium">{{ $product->stok > 0 ? $product->stok.' tersedia' : 'Habis' }}</dd>
                </div>
                <div>
                    <dt class="text-muted">Berat</dt>
                    <dd class="mt-1 font-medium">{{ $product->berat }} g</dd>
                </div>
            </dl>
            @livewire('add-to-cart', ['product' => $product], key('add-product-'.$product->id))

            <div class="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <div class="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-md bg-surface text-muted">
                    @include('storefront.partials.shop-mark', ['shop' => $product->toko])
                </div>
                <div class="min-w-0 flex-1">
                    <p class="text-xs text-muted">Dijual oleh</p>
                    <h2 class="break-words text-sm font-semibold">{{ $product->toko->nama_toko }}</h2>
                    @if ($product->toko->alamat)
                        <p class="break-words text-sm text-muted">{{ $product->toko->alamat }}</p>
                    @endif
                </div>
                <a href="{{ route('storefront.shop', $product->toko->slug) }}" class="inline-flex min-h-10 shrink-0 items-center text-sm font-medium text-primary hover:underline">Lihat toko</a>
            </div>
        </section>

        <section aria-labelledby="judul-deskripsi" class="rounded-md border border-border bg-white p-5 sm:p-6 md:col-span-2">
            <h2 id="judul-deskripsi" class="text-lg font-semibold">Deskripsi produk</h2>
            <p class="mt-3 max-w-prose whitespace-pre-line break-words text-sm leading-relaxed">{{ strip_tags($product->detail) }}</p>
        </section>

        <section aria-labelledby="judul-ulasan" class="rounded-md border border-border bg-white p-5 sm:p-6 md:col-span-2">
            <h2 id="judul-ulasan" class="text-lg font-semibold">Ulasan pembeli</h2>
            @forelse ($product->reviews as $review)
                <div class="mt-3 border-t border-border pt-3 text-sm first:mt-0 first:border-0 first:pt-0">
                    <p class="font-semibold">{{ $review->rating }} / 5</p>
                    @if ($review->komentar)
                        <p class="mt-1 text-muted">{{ $review->komentar }}</p>
                    @endif
                </div>
            @empty
                <p class="mt-3 text-sm text-muted">Belum ada ulasan untuk produk ini.</p>
            @endforelse

            @auth('customer')
                @if ($canReview ?? false)
                    <form action="{{ route('storefront.review.store', $product->slug) }}" method="post" class="mt-5 border-t border-border pt-4 text-sm">
                        @csrf
                        <label for="rating" class="mb-1 block font-medium">Beri rating</label>
                        <select id="rating" name="rating" required class="form-field mb-3 w-32">
                            @for ($i = 5; $i >= 1; $i--)
                                <option value="{{ $i }}">{{ $i }}</option>
                            @endfor
                        </select>
                        <label for="komentar" class="mb-1 block font-medium">Komentar (opsional)</label>
                        <textarea id="komentar" name="komentar" rows="3" maxlength="1000" class="block w-full rounded-md border border-border px-3 py-2 text-sm"></textarea>
                        @error('review')
                            <p class="mt-1 text-red-700">{{ $message }}</p>
                        @enderror
                        <x-button type="submit" class="mt-3">Kirim ulasan</x-button>
                    </form>
                @elseif ($alreadyReviewed ?? false)
                    <p class="mt-5 border-t border-border pt-4 text-sm text-muted">Kamu sudah memberi ulasan untuk produk ini.</p>
                @endif
            @endauth
        </section>
    </div>
@endcomponent
