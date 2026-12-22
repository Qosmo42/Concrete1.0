@component('layouts.dashboard', ['judul' => $judul])
    <section aria-label="Ringkasan operasional" class="max-w-3xl overflow-hidden rounded-lg border border-border bg-white">
        <dl class="divide-y divide-border">
            <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt><a href="{{ route('backend.toko.index') }}" class="text-sm font-medium text-primary hover:underline">Toko menunggu persetujuan</a></dt>
                <dd class="text-lg font-semibold tabular-nums">{{ $tokoPending }}</dd>
            </div>
            <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt><a href="{{ route('backend.pesanan.index', ['tanggal_awal' => today()->toDateString(), 'tanggal_akhir' => today()->toDateString()]) }}" class="text-sm font-medium text-primary hover:underline">Pesanan hari ini</a></dt>
                <dd class="text-lg font-semibold tabular-nums">{{ $pesananHariIni }}</dd>
            </div>
            <div class="flex items-center justify-between gap-4 px-4 py-3">
                <dt><a href="{{ route('backend.produk.index') }}" class="text-sm font-medium text-primary hover:underline">Produk aktif</a></dt>
                <dd class="text-lg font-semibold tabular-nums">{{ $produkAktif }}</dd>
            </div>
        </dl>
    </section>
@endcomponent
