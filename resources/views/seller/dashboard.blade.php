@component('layouts.dashboard', ['judul' => 'Dashboard Toko'])
    <section class="max-w-3xl">
        @if ($toko)
            <div class="mb-3 flex flex-wrap items-center gap-2">
                <h2 class="text-base font-semibold">{{ $toko->nama_toko }}</h2>
                @if ($toko->isApproved())
                    <x-badge>Disetujui</x-badge>
                @elseif ($toko->status === \App\Models\Toko::STATUS_REJECTED)
                    <x-badge color="red">Ditolak</x-badge>
                @else
                    <x-badge color="gray">Menunggu persetujuan</x-badge>
                @endif
            </div>

            @unless ($toko->isApproved())
                <p class="mb-4 border-l-2 border-border pl-3 text-sm text-muted">
                    @if ($toko->status === \App\Models\Toko::STATUS_REJECTED)
                        Pengajuan tokomu belum disetujui. Hubungi tim Rakita untuk mengetahui langkah berikutnya.
                    @else
                        Tokomu sedang menunggu persetujuan admin Rakita. Menu produk akan tersedia setelah tokomu disetujui.
                    @endif
                </p>
            @endunless

            <dl class="divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
                <div class="flex items-center justify-between gap-4 px-4 py-3">
                    <dt class="text-sm font-medium">
                        @if ($toko->isApproved())
                            <a href="{{ route('backend.produk.index') }}" class="text-primary hover:underline">Jumlah produk</a>
                        @else
                            Jumlah produk
                        @endif
                    </dt>
                    <dd class="text-lg font-semibold tabular-nums">{{ $toko->produk_count }}</dd>
                </div>
                <div class="flex items-center justify-between gap-4 px-4 py-3">
                    <dt><a href="{{ route('seller.pesanan') }}" class="text-sm font-medium text-primary hover:underline">Pesanan masuk hari ini</a></dt>
                    <dd class="text-lg font-semibold tabular-nums">{{ $pesananHariIni }}</dd>
                </div>
            </dl>
        @else
            <p class="mb-3 text-sm text-muted">Daftarkan tokomu sebelum mulai berjualan di Rakita.</p>
            <a href="{{ route('seller.register') }}" class="btn-primary">Daftarkan toko</a>
        @endif
    </section>
@endcomponent
