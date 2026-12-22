@component('layouts.storefront', ['judul' => 'Lacak pesanan'])
    <div class="mx-auto max-w-2xl space-y-5">
        <section aria-labelledby="judul-lacak" class="rounded-md border border-border bg-white p-5 sm:p-6">
            <h1 id="judul-lacak" class="text-2xl font-bold tracking-tight sm:text-3xl">Lacak pesanan</h1>
            <p class="mt-2 text-sm text-muted">Gunakan kode yang tercantum di halaman pembayaran.</p>
            <form action="{{ route('track-order') }}" method="get" class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div class="min-w-0 flex-1">
                    <x-input name="kode_pesanan" label="Kode pesanan" :value="$code" maxlength="255" required />
                </div>
                <x-button type="submit" class="shrink-0">Lacak pesanan</x-button>
            </form>
        </section>
        @if ($order)
            <section aria-labelledby="judul-hasil" class="space-y-4 rounded-md border border-border bg-white p-5 sm:p-6">
                <h2 id="judul-hasil" class="break-words text-lg font-semibold">Pesanan {{ $order->kode_pesanan }}</h2>
                <dl class="flex flex-wrap gap-4 rounded-md bg-surface p-3 sm:gap-8">
                    <div>
                        <dt class="mb-1 text-sm text-muted">Pembayaran</dt>
                        <dd>@include('checkout.status-badge', ['status' => $order->status_pembayaran])</dd>
                    </div>
                    <div>
                        <dt class="mb-1 text-sm text-muted">Pesanan</dt>
                        <dd>@include('checkout.status-badge', ['status' => $order->status_pesanan])</dd>
                    </div>
                </dl>
                @foreach ($order->item->groupBy('toko_id') as $items)
                    <section class="border-t border-border pt-3">
                        <h3 class="mb-2 break-words font-semibold">{{ $items->first()->toko->nama_toko }}</h3>
                        <ul class="space-y-2 text-sm">
                            @foreach ($items as $item)
                                <li class="flex flex-wrap items-center justify-between gap-2">
                                    <span class="min-w-0 break-words">{{ $item->qty }} × {{ $item->nama_produk }}</span>
                                    @include('checkout.status-badge', ['status' => $item->status_item])
                                </li>
                            @endforeach
                        </ul>
                    </section>
                @endforeach
            </section>
        @elseif ($searched)
            <p role="status" class="rounded-md border border-border bg-white p-4 text-sm">Pesanan tidak ditemukan. Periksa kembali kode pesananmu.</p>
        @endif
    </div>
@endcomponent
