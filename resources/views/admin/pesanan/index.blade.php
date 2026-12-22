@component('layouts.dashboard', ['judul' => 'Pesanan Rakita'])
    <x-card>
        <form method="GET" action="{{ route('backend.pesanan.index') }}" class="mb-5 flex flex-wrap items-end gap-3">
            <x-input type="date" name="tanggal_awal" label="Dari tanggal" :value="old('tanggal_awal', request('tanggal_awal'))" />
            <x-input type="date" name="tanggal_akhir" label="Hingga tanggal" :value="old('tanggal_akhir', request('tanggal_akhir'))" />
            <x-button type="submit">Saring</x-button>
            @if (request()->filled('tanggal_awal') || request()->filled('tanggal_akhir'))
                <a href="{{ route('backend.pesanan.index') }}" class="btn-secondary">Hapus Filter</a>
            @endif
        </form>
        <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
                <thead class="border-b border-black/10">
                    <tr>
                        <th scope="col" class="p-2">Kode pesanan</th>
                        <th scope="col" class="p-2">Tanggal</th>
                        <th scope="col" class="p-2">Pembeli</th>
                        <th scope="col" class="p-2">Total</th>
                        <th scope="col" class="p-2">Pembayaran</th>
                        <th scope="col" class="p-2">Status pesanan</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($pesanan as $row)
                        <tr class="border-b border-black/5">
                            <td class="p-2 font-medium">{{ $row->kode_pesanan }}</td>
                            <td class="p-2">{{ $row->created_at->format('d/m/Y H:i') }}</td>
                            <td class="p-2">{{ $row->nama_customer }}</td>
                            <td class="p-2">Rp {{ number_format($row->total, 0, ',', '.') }}</td>
                            <td class="p-2">{{ ucfirst($row->status_pembayaran) }}</td>
                            <td class="p-2">{{ ucfirst($row->status_pesanan) }}</td>
                        </tr>
                    @empty
                        <tr><td colspan="6" class="p-4">Tidak ada pesanan untuk rentang tanggal ini.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
        <div class="mt-4">{{ $pesanan->links() }}</div>
    </x-card>
@endcomponent
