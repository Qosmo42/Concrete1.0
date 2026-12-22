@component('layouts.dashboard', ['judul' => $judul])
    @if (auth()->user()->toko?->isApproved())
        <div class="mb-3">
            <a href="{{ route('backend.produk.create') }}" class="btn-primary">Tambah produk</a>
        </div>
    @endif

    <div class="overflow-x-auto rounded-lg border border-border bg-white">
        <table class="data-table">
            <caption class="sr-only">Daftar produk</caption>
            <thead>
                <tr>
                    <th scope="col">Produk</th>
                    <th scope="col">Kategori</th>
                    <th scope="col" class="text-right">Harga</th>
                    <th scope="col" class="text-right">Stok</th>
                    <th scope="col">Status</th>
                    <th scope="col" class="text-right">Tindakan</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($index as $row)
                    <tr>
                        <th scope="row" class="font-medium">
                            <div class="flex min-w-36 items-center gap-2.5">
                                <img src="{{ \App\Support\StorefrontProducts::photoUrl($row->foto ?: 'img-default.jpg') }}" alt="" width="36" height="36" loading="lazy" class="size-9 shrink-0 rounded-md object-cover">
                                <a href="{{ route('backend.produk.show', $row) }}" class="hover:text-primary hover:underline">{{ $row->nama_produk }}</a>
                            </div>
                        </th>
                        <td>{{ $row->kategori->nama_kategori }}</td>
                        <td class="whitespace-nowrap text-right tabular-nums">{{ \App\Support\Rupiah::format($row->harga) }}</td>
                        <td class="text-right tabular-nums">{{ $row->stok }}</td>
                        <td><x-badge :color="$row->status ? 'primary' : 'gray'">{{ $row->status ? 'Aktif' : 'Nonaktif' }}</x-badge></td>
                        <td>
                            <div class="flex justify-end gap-1 whitespace-nowrap">
                                <a href="{{ route('backend.produk.edit', $row) }}" class="table-action" aria-label="Ubah {{ $row->nama_produk }}">Ubah</a>
                                <form method="POST" action="{{ route('backend.produk.destroy', $row) }}" onsubmit="return confirm('Yakin hapus?')">
                                    @csrf
                                    @method('DELETE')
                                    <button type="submit" class="table-action text-red-700 hover:bg-red-50" aria-label="Hapus {{ $row->nama_produk }}">Hapus</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="6" class="text-muted">Belum ada produk.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>
@endcomponent
