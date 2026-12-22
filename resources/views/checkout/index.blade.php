@component('layouts.storefront', ['judul' => 'Checkout'])
    <a href="{{ route('storefront.cart') }}" class="mb-2 inline-block text-sm font-medium text-primary hover:underline">Kembali ke keranjang</a>
    <h1 class="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">Checkout</h1>
    @error('checkout')
        <p class="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{{ $message }}</p>
    @enderror
    <form action="{{ route('checkout.store') }}" method="post" class="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(16rem,24rem)]">
        @csrf
        <section aria-labelledby="judul-pengiriman" class="space-y-4 rounded-md border border-border bg-white p-4 sm:p-5">
            <h2 id="judul-pengiriman" class="text-lg font-semibold">Pengiriman</h2>
            <div>
                <label for="alamat_kirim" class="mb-1 block text-sm font-medium">Alamat pengiriman</label>
                <textarea id="alamat_kirim" name="alamat_kirim" rows="4" required maxlength="2000" autocomplete="street-address" class="block w-full rounded-md border border-border px-3 py-2 text-base sm:text-sm" @error('alamat_kirim') aria-invalid="true" aria-describedby="alamat-kirim-error" @enderror>{{ old('alamat_kirim', $address) }}</textarea>
                @error('alamat_kirim')
                    <p id="alamat-kirim-error" class="mt-1 text-sm text-red-700">{{ $message }}</p>
                @enderror
            </div>
            <div>
                <label for="catatan" class="mb-1 block text-sm font-medium">Catatan (opsional)</label>
                <textarea id="catatan" name="catatan" rows="3" maxlength="1000" class="block w-full rounded-md border border-border px-3 py-2 text-base sm:text-sm" @error('catatan') aria-invalid="true" aria-describedby="catatan-error" @enderror>{{ old('catatan') }}</textarea>
                @error('catatan')
                    <p id="catatan-error" class="mt-1 text-sm text-red-700">{{ $message }}</p>
                @enderror
            </div>
            <div>
                <label for="kode_kupon" class="mb-1 block text-sm font-medium">Kode kupon (opsional)</label>
                <input id="kode_kupon" name="kode_kupon" value="{{ old('kode_kupon') }}" maxlength="40" class="block w-full rounded-md border border-border px-3 py-2 text-base sm:text-sm uppercase" @error('kupon') aria-invalid="true" aria-describedby="kupon-error" @enderror>
                @error('kupon')
                    <p id="kupon-error" class="mt-1 text-sm text-red-700">{{ $message }}</p>
                @enderror
            </div>
        </section>
        <section aria-labelledby="judul-ringkasan" class="rounded-md border border-border bg-white p-4 sm:p-5">
            <h2 id="judul-ringkasan" class="mb-3 text-lg font-semibold">Ringkasan pesanan</h2>
            @foreach ($shops as $lines)
                <section class="space-y-2 border-t border-border py-3 text-sm">
                    <h3 class="break-words font-semibold">{{ $lines->first()->produk->toko->nama_toko }}</h3>
                    <ul class="space-y-2">
                        @foreach ($lines as $line)
                            <li class="flex justify-between gap-3">
                                <span class="min-w-0 break-words text-muted">{{ $line->qty }} × {{ $line->produk->nama_produk }}</span>
                                <span class="shrink-0 tabular-nums">{{ \App\Support\Rupiah::format($line->subtotal()) }}</span>
                            </li>
                        @endforeach
                    </ul>
                    <p class="flex justify-between gap-3 font-medium">Subtotal toko <span class="tabular-nums">{{ \App\Support\Rupiah::format($lines->sum(fn ($line) => $line->subtotal())) }}</span></p>
                </section>
            @endforeach
            <p class="mb-4 flex justify-between gap-3 border-t border-border pt-3 font-bold">Total <span class="tabular-nums">{{ \App\Support\Rupiah::format($total) }}</span></p>
            <x-button type="submit" class="w-full">Buat pesanan</x-button>
        </section>
    </form>
@endcomponent
