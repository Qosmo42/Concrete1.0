@component('layouts.dashboard', ['judul' => $judul])
    <div class="mb-3">
        <a href="{{ route('backend.kategori.create') }}" class="btn-primary">Tambah kategori</a>
    </div>
    <div class="max-w-3xl overflow-x-auto rounded-lg border border-border bg-white">
        <table class="data-table">
            <caption class="sr-only">Daftar kategori</caption>
            <thead>
                <tr>
                    <th scope="col">Nama kategori</th>
                    <th scope="col" class="text-right">Tindakan</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($index as $row)
                    <tr>
                        <th scope="row" class="font-medium">
                            <div class="flex items-center gap-2.5">
                                @if ($row->icon)
                                    <img src="{{ asset('storage/' . $row->icon) }}" alt="" width="32" height="32" loading="lazy" class="size-8 shrink-0 rounded-md object-cover">
                                @endif
                                {{ $row->nama_kategori }}
                            </div>
                        </th>
                        <td>
                            <div class="flex justify-end gap-1 whitespace-nowrap">
                                <a href="{{ route('backend.kategori.edit', $row) }}" class="table-action" aria-label="Ubah {{ $row->nama_kategori }}">Ubah</a>
                                <form method="POST" action="{{ route('backend.kategori.destroy', $row) }}" onsubmit="return confirm('Yakin hapus?')">
                                    @csrf
                                    @method('DELETE')
                                    <button type="submit" class="table-action text-red-700 hover:bg-red-50" aria-label="Hapus {{ $row->nama_kategori }}">Hapus</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="2" class="text-muted">Belum ada kategori.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>
@endcomponent
