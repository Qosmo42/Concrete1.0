<div>
    @error('cart')
        <p class="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{{ $message }}</p>
    @enderror
    @if ($lines->isEmpty())
        <section class="rounded-md border border-border bg-white p-5">
            <p class="mb-4">Keranjangmu masih kosong.</p>
            <a href="{{ route('storefront.home') }}#katalog" class="btn-primary">Lihat katalog</a>
        </section>
    @else
        <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <ul class="divide-y divide-border rounded-md border border-border bg-white" aria-label="Produk dalam keranjang">
                @foreach ($lines as $line)
                    @php($product = $line->produk)
                    @php($available = $product->status && $product->toko->isApproved())
                    <li wire:key="keranjang-{{ $line->id }}" class="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3 p-3 sm:grid-cols-[4.5rem_minmax(0,1fr)_auto] sm:gap-4 sm:p-4">
                        <div class="aspect-square self-start overflow-hidden rounded-md border border-border bg-surface">
                            @if ($product->foto && $product->foto !== 'img-default.jpg')
                                <img src="{{ \App\Support\StorefrontProducts::photoUrl($product->foto) }}" alt="" loading="lazy" class="h-full w-full object-cover">
                            @endif
                        </div>
                        <div class="min-w-0 text-sm">
                            @if ($available)
                                <a href="{{ route('storefront.product', $product->slug) }}" class="break-words font-semibold hover:text-primary hover:underline">{{ $product->nama_produk }}</a>
                            @else
                                <p class="break-words font-semibold">{{ $product->nama_produk }}</p>
                            @endif
                            <p class="mt-0.5 break-words text-muted">{{ $product->toko->nama_toko }}</p>
                            <p class="mt-1 tabular-nums">{{ \App\Support\Rupiah::format($product->harga) }} per produk</p>
                            @if (! $available || $line->qty > $product->stok)
                                <p class="mt-1 text-xs text-red-700">{{ $available ? 'Jumlah melebihi stok tersedia.' : 'Produk tidak tersedia.' }}</p>
                            @endif
                        </div>
                        <div class="col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:col-start-3 sm:flex-col sm:items-end">
                            <p class="text-sm font-semibold tabular-nums">{{ \App\Support\Rupiah::format($line->subtotal()) }}</p>
                            <div class="flex items-center gap-2 text-sm">
                                <button type="button" wire:click="decrease({{ $product->id }})" wire:loading.attr="disabled" class="h-9 w-9 rounded-md border border-border text-base hover:border-primary disabled:opacity-60" aria-label="Kurangi {{ $product->nama_produk }}">−</button>
                                <span class="min-w-5 text-center tabular-nums">{{ $line->qty }}</span>
                                <button type="button" wire:click="increase({{ $product->id }})" wire:loading.attr="disabled" @disabled(! $available || $line->qty >= $product->stok) class="h-9 w-9 rounded-md border border-border text-base hover:border-primary disabled:opacity-60" aria-label="Tambah {{ $product->nama_produk }}">+</button>
                                <button type="button" wire:click="remove({{ $product->id }})" wire:loading.attr="disabled" class="min-h-9 text-xs text-muted hover:text-ink hover:underline disabled:opacity-60" aria-label="Hapus {{ $product->nama_produk }}">Hapus</button>
                            </div>
                        </div>
                    </li>
                @endforeach
            </ul>
            <section aria-labelledby="judul-ringkasan" class="rounded-md border border-border bg-white p-4">
                <h2 id="judul-ringkasan" class="text-lg font-semibold">Ringkasan belanja</h2>
                <p class="my-4 flex justify-between gap-3 border-t border-border pt-3 text-sm font-semibold">Total <span class="tabular-nums">{{ \App\Support\Rupiah::format($total) }}</span></p>
                <a href="{{ route('checkout.index') }}" class="btn-primary w-full">Lanjut ke checkout</a>
            </section>
        </div>
    @endif
</div>
