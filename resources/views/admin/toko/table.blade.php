<section>
    <x-card>
        <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
                <thead class="border-b border-black/10">
                    <tr>
                        <th scope="col" class="p-2">Nama toko</th>
                        <th scope="col" class="p-2">Pemilik</th>
                        <th scope="col" class="p-2">Status</th>
                        <th scope="col" class="p-2">Tindakan</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($toko as $row)
                        <tr wire:key="toko-{{ $row->id }}" class="border-b border-black/5">
                            <td class="p-2">{{ $row->nama_toko }}</td>
                            <td class="p-2">{{ $row->user->nama }}</td>
                            <td class="p-2">
                                @if ($row->isApproved())
                                    <x-badge color="teal">Disetujui</x-badge>
                                @elseif ($row->status === \App\Models\Toko::STATUS_REJECTED)
                                    <x-badge color="red">Ditolak</x-badge>
                                @else
                                    <x-badge color="terracotta">Menunggu Persetujuan</x-badge>
                                @endif
                            </td>
                            <td class="p-2">
                                <div class="flex flex-wrap gap-2">
                                    @can('approve', $row)
                                        @unless ($row->isApproved())
                                            <x-button wire:click="approve({{ $row->id }})" wire:loading.attr="disabled">Setujui</x-button>
                                        @endunless
                                        @if ($row->status !== \App\Models\Toko::STATUS_REJECTED)
                                            <x-button variant="secondary" wire:click="reject({{ $row->id }})" wire:loading.attr="disabled">Tolak</x-button>
                                        @endif
                                    @endcan
                                </div>
                            </td>
                        </tr>
                    @empty
                        <tr><td colspan="4" class="p-4">Belum ada toko yang terdaftar di Rakita.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
        <div class="mt-4">{{ $toko->links() }}</div>
    </x-card>
</section>
