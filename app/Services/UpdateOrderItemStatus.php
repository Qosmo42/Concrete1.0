<?php

namespace App\Services;

use App\Models\Pesanan;
use App\Models\PesananItem;
use Illuminate\Support\Facades\DB;

class UpdateOrderItemStatus
{
    public const NEXT_STATUS = [
        'diproses' => 'dikirim',
        'dikirim' => 'selesai',
    ];

    public function update(PesananItem $item, string $statusBaru): void
    {
        $statusSebelumnya = array_search($statusBaru, self::NEXT_STATUS, true);
        abort_if($statusSebelumnya === false, 422);

        DB::transaction(function () use ($item, $statusBaru, $statusSebelumnya): void {
            // Penjual dari toko berbeda bisa memperbarui pesanan yang sama.
            $order = Pesanan::query()->lockForUpdate()->findOrFail(
                $item->pesanan_id,
                ['id', 'status_pembayaran', 'status_pesanan'],
            );
            abort_unless($order->status_pembayaran === 'dibayar', 403, 'Pesanan belum dibayar.');

            $updated = $order->item()->whereKey($item->getKey())
                ->where('status_item', $statusSebelumnya)
                ->update(['status_item' => $statusBaru]);

            if ($updated) {
                $this->syncOrderStatus($order);
            }
        });
    }

    private function syncOrderStatus(Pesanan $order): void
    {
        $statuses = $order->item()->distinct()->lockForUpdate()->pluck('status_item');
        $status = match (true) {
            $statuses->all() === ['selesai'] => 'selesai',
            $statuses->contains('dikirim') || $statuses->contains('selesai') => 'dikirim',
            default => 'diproses',
        };

        if ($order->status_pesanan !== $status) {
            $order->update(['status_pesanan' => $status]);
        }
    }
}
