@component('layouts.dashboard', ['judul' => 'Kupon'])
    <div class="mb-4 flex justify-end">
        <a href="{{ route('backend.kupon.create') }}" class="btn-primary">Tambah Kupon</a>
    </div>
    <x-card class="overflow-x-auto p-0">
        <table class="w-full text-left text-sm">
            <thead class="border-b border-border text-xs uppercase text-muted">
                <tr>
                    <th class="px-4 py-3">Kode</th>
                    <th class="px-4 py-3">Tipe</th>
                    <th class="px-4 py-3">Nilai</th>
                    <th class="px-4 py-3">Kuota</th>
                    <th class="px-4 py-3">Periode</th>
                    <th class="px-4 py-3">Status</th>
                    <th class="px-4 py-3"></th>
                </tr>
            </thead>
            <tbody class="divide-y divide-border">
                @forelse ($kupon as $row)
                    <tr>
                        <td class="px-4 py-3 font-mono font-semibold">{{ $row->kode }}</td>
                        <td class="px-4 py-3">{{ $row->tipe === 'persen' ? 'Persen' : 'Potongan tetap' }}</td>
                        <td class="px-4 py-3">{{ $row->tipe === 'persen' ? $row->nilai.'%' : \App\Support\Rupiah::format($row->nilai) }}</td>
                        <td class="px-4 py-3">{{ $row->kuota_terpakai }} / {{ $row->kuota_total }}</td>
                        <td class="px-4 py-3 text-xs text-muted">
                            {{ $row->mulai?->format('d/m/Y') ?? '-' }} s/d {{ $row->selesai?->format('d/m/Y') ?? '-' }}
                        </td>
                        <td class="px-4 py-3">
                            <x-badge :color="$row->aktif ? 'teal' : 'gray'">{{ $row->aktif ? 'Aktif' : 'Nonaktif' }}</x-badge>
                        </td>
                        <td class="px-4 py-3 text-right">
                            <a href="{{ route('backend.kupon.edit', $row) }}" class="font-medium text-primary hover:underline">Ubah</a>
                            <form action="{{ route('backend.kupon.destroy', $row) }}" method="POST" class="inline" onsubmit="return confirm('Hapus kupon ini?')">
                                @csrf
                                @method('DELETE')
                                <button type="submit" class="ml-3 font-medium text-red-600 hover:underline">Hapus</button>
                            </form>
                        </td>
                    </tr>
                @empty
                    <tr>
                        <td colspan="7" class="px-4 py-6 text-center text-muted">Belum ada kupon.</td>
                    </tr>
                @endforelse
            </tbody>
        </table>
    </x-card>
@endcomponent
