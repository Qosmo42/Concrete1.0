<div class="mx-auto max-w-xl">
    <h1 class="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">Pembayaran pesanan</h1>
    <section aria-label="Detail pembayaran" class="space-y-4 rounded-md border border-border bg-white p-4 sm:p-6">
        <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
                <p class="text-sm text-muted">Kode pesanan</p>
                <p class="break-words font-semibold tabular-nums">{{ $order->kode_pesanan }}</p>
            </div>
            <div aria-live="polite">
                @include('checkout.status-badge', ['status' => $order->status_pembayaran])
            </div>
        </div>
        <dl class="space-y-3 border-y border-border py-3">
            <div>
                <dt class="text-sm text-muted">Total pembayaran</dt>
                <dd class="text-2xl font-bold tabular-nums">{{ \App\Support\Rupiah::format($order->total) }}</dd>
            </div>
            <div>
                <dt class="mb-0.5 text-sm text-muted">Toko tujuan</dt>
                <dd><ul class="space-y-1 break-words text-sm">
                    @foreach ($shops as $item)
                        <li>{{ $item->toko->nama_toko }}</li>
                    @endforeach
                </ul></dd>
            </div>
        </dl>
        @if ($qrImage)
            <div class="rounded-md bg-surface p-3 text-center sm:p-4">
                <h2 class="font-semibold">QRIS simulasi</h2>
                <p class="mb-3 mt-1 text-sm text-muted">Tidak ada uang yang ditagihkan.</p>
                <img src="{{ $qrImage }}" alt="Kode QR pembayaran simulasi" width="280" height="280" class="mx-auto h-auto max-w-full bg-white">
                <x-button wire:click="markPaid" wire:loading.attr="disabled" wire:target="markPaid" class="mt-4 w-full disabled:opacity-60 sm:w-auto">Saya Sudah Bayar</x-button>
            </div>
        @elseif ($order->status_pembayaran === 'dibayar')
            <p class="rounded-md border border-border bg-surface p-3 text-sm" role="status">Pembayaran simulasi berhasil dicatat.</p>
        @elseif ($order->status_pesanan === 'dibatalkan')
            <p class="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">Pesanan ini sudah dibatalkan.</p>
        @endif
        <a href="{{ route('track-order', ['kode_pesanan' => $order->kode_pesanan]) }}" class="inline-block text-sm font-medium text-primary hover:underline">Lacak pesanan</a>
    </section>
</div>
