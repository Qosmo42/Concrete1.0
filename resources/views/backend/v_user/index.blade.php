@component('layouts.dashboard', ['judul' => $judul])
    <div class="mb-3">
        <a href="{{ route('backend.user.create') }}" class="btn-primary">Tambah pengguna</a>
    </div>
    <div class="overflow-x-auto rounded-lg border border-border bg-white">
        <table class="data-table">
            <caption class="sr-only">Daftar pengguna Rakita</caption>
            <thead>
                <tr>
                    <th scope="col">Nama</th>
                    <th scope="col">Email</th>
                    <th scope="col">Peran</th>
                    <th scope="col">Status</th>
                    <th scope="col" class="text-right">Tindakan</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($index as $row)
                    <tr>
                        <th scope="row" class="font-medium">
                            <div class="flex min-w-36 items-center gap-2.5">
                                <img src="{{ asset('storage/img-user/'.($row->foto ?: 'img-default.jpg')) }}" alt="" width="32" height="32" loading="lazy" class="size-8 shrink-0 rounded-md object-cover">
                                {{ $row->nama }}
                            </div>
                        </th>
                        <td>{{ $row->email }}</td>
                        <td>{{ $row->isAdmin() ? 'Admin' : 'Penjual' }}</td>
                        <td class="whitespace-nowrap"><x-badge :color="$row->status ? 'primary' : 'gray'">{{ $row->status ? 'Aktif' : 'Nonaktif' }}</x-badge></td>
                        <td>
                            <div class="flex justify-end gap-1 whitespace-nowrap">
                                <a href="{{ route('backend.user.edit', $row->id) }}" class="table-action" aria-label="Ubah {{ $row->nama }}">Ubah</a>
                                <form method="post" action="{{ route('backend.user.destroy', $row->id) }}" onsubmit="return confirm('Hapus pengguna ini? Tindakan ini tidak bisa dibatalkan.')">
                                    @csrf
                                    @method('delete')
                                    <button type="submit" class="table-action text-red-700 hover:bg-red-50" aria-label="Hapus {{ $row->nama }}">Hapus</button>
                                </form>
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="5" class="text-muted">Belum ada pengguna.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>
@endcomponent
