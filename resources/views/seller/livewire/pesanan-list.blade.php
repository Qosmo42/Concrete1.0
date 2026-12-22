<section>
    <x-card>
        <div class="mb-4">
            <label for="status-item" class="mb-1 block text-sm font-medium">Status item</label>
            <select id="status-item" wire:model.live="status" class="rounded-lg border border-black/10 px-3 py-2 text-sm">
                <option value="">Semua status</option>
                @foreach ($statusLabels as $value => $label)
                    <option value="{{ $value }}">{{ $label }}</option>
                @endforeach
            </select>
        </div>

        <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
                <thead class="border-b border-black/10">
                    <tr>
                        <th scope="col" class="p-2">Pesanan</th>
                        <th scope="col" class="p-2">Produk</th>
                        <th scope="col" class="p-2">Jumlah</th>
                        <th scope="col" class="p-2">Subtotal</th>
                        <th scope="col" class="p-2">Status</th>
                        <th scope="col" class="p-2">Tindakan</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($items as $item)
                        <tr wire:key="item-{{ $item->id }}" class="border-b border-black/5">
                            <td class="p-2">
                                {{ $item->pesanan->kode_pesanan }}
                                <span class="block text-xs">{{ $item->pesanan->created_at->format('d/m/Y') }}</span>
                            </td>
                            <td class="p-2">{{ $item->nama_produk }}</td>
                            <td class="p-2">{{ $item->qty }}</td>
                            <td class="p-2">Rp {{ number_format($item->subtotal, 0, ',', '.') }}</td>
                            <td class="p-2">{{ $statusLabels[$item->status_item] }}</td>
                            <td class="p-2">
                                @if (!isset($nextStatus[$item->status_item]))
                                    —
                                @elseif ($item->pesanan->status_pembayaran !== 'dibayar')
                                    Belum dibayar
                                @else
                                    <x-button variant="secondary" wire:click="updateStatus({{ $item->id }}, '{{ $nextStatus[$item->status_item] }}')" wire:loading.attr="disabled">
                                        {{ $item->status_item === 'diproses' ? 'Tandai Dikirim' : 'Tandai Selesai' }}
                                    </x-button>
                                @endif
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="6" class="p-4">Belum ada item pesanan untuk ditampilkan.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>

        <div class="mt-4">{{ $items->links() }}</div>
    </x-card>
</section>
