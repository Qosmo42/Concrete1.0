@component('layouts.dashboard', ['judul' => $judul])
    <div class="max-w-4xl space-y-4">
        <x-card>
            <div class="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
                <img src="{{ \App\Support\StorefrontProducts::photoUrl($show->foto ?: 'img-default.jpg') }}" alt="Foto utama {{ $show->nama_produk }}" class="aspect-square w-full max-w-48 rounded-md bg-surface object-contain">
                <div class="space-y-4">
                    <div>
                        <h2 class="text-xl font-semibold">{{ $show->nama_produk }}</h2>
                        <p class="mb-1 text-sm text-muted">{{ $show->kategori->nama_kategori }}</p>
                        @if ($show->status)
                            <x-badge>Aktif</x-badge>
                        @else
                            <x-badge color="gray">Nonaktif</x-badge>
                        @endif
                    </div>
                    <dl class="grid grid-cols-3 gap-3 text-sm">
                        <div><dt>Harga</dt><dd class="font-semibold">{{ \App\Support\Rupiah::format($show->harga) }}</dd></div>
                        <div><dt>Stok</dt><dd class="font-semibold">{{ $show->stok }}</dd></div>
                        <div><dt>Berat</dt><dd class="font-semibold">{{ $show->berat }} g</dd></div>
                    </dl>
                    <div>
                        <h3 class="font-medium">Detail Produk</h3>
                        <p class="mt-1 whitespace-pre-line break-words text-sm">{{ trim(html_entity_decode(strip_tags(preg_replace('~<br\s*/?>|</(?:div|p|li|blockquote)>~i', "\n", $show->detail)), ENT_QUOTES | ENT_HTML5, 'UTF-8')) }}</p>
                    </div>
                </div>
            </div>
        </x-card>

        <section class="border-t border-border pt-3">
            <h2 class="mb-3 text-base font-semibold">Foto Tambahan</h2>
            <ul class="grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
                @forelse ($show->fotoProduk as $gambar)
                    <li>
                        <img src="{{ \App\Support\StorefrontProducts::photoUrl($gambar->foto) }}" alt="Foto tambahan {{ $loop->iteration }} untuk {{ $show->nama_produk }}" loading="lazy" class="aspect-square w-full rounded-lg object-cover">
                    </li>
                @empty
                    <li class="col-span-full text-sm text-muted">Belum ada foto tambahan.</li>
                @endforelse
            </ul>
        </section>

        <div class="flex flex-wrap gap-2">
            <a href="{{ route('backend.produk.index') }}" class="btn-secondary">Kembali</a>
            @can('update', $show)
                <a href="{{ route('backend.produk.edit', $show) }}" class="btn-primary">Ubah Produk</a>
            @endcan
        </div>
    </div>
@endcomponent
