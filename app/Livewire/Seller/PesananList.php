<?php

namespace App\Livewire\Seller;

use App\Models\PesananItem;
use App\Models\User;
use App\Services\UpdateOrderItemStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\View\View;
use Livewire\Component;
use Livewire\WithPagination;

class PesananList extends Component
{
    use WithPagination;

    private const STATUS_LABELS = [
        'diproses' => 'Diproses',
        'dikirim' => 'Dikirim',
        'selesai' => 'Selesai',
        'dibatalkan' => 'Dibatalkan',
    ];

    public string $status = '';

    public function updatedStatus(): void
    {
        $this->resetPage();
    }

    public function updateStatus(int $itemId, string $statusBaru, UpdateOrderItemStatus $updater): void
    {
        $item = $this->items()->find($itemId, ['id', 'pesanan_id']);

        if ($item) {
            $updater->update($item, $statusBaru);
        }
    }

    public function render(): View
    {
        $items = $this->items()
            ->with('pesanan:id,kode_pesanan,created_at,status_pembayaran')
            ->when(isset(self::STATUS_LABELS[$this->status]), fn (Builder $query) => $query->where('status_item', $this->status))
            ->latest('id')
            ->paginate(15);

        return view('seller.livewire.pesanan-list', [
            'items' => $items,
            'statusLabels' => self::STATUS_LABELS,
            'nextStatus' => UpdateOrderItemStatus::NEXT_STATUS,
        ]);
    }

    private function items(): Builder
    {
        $seller = auth('web')->user();
        abort_unless($seller?->role === User::ROLE_SELLER, 403);

        return PesananItem::query()->where('toko_id', $seller->toko?->id);
    }
}
