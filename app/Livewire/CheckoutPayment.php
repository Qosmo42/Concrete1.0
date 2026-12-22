<?php

namespace App\Livewire;

use App\Services\QrisSimulator;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Livewire\Attributes\Locked;
use Livewire\Component;

class CheckoutPayment extends Component
{
    #[Locked]
    public string $orderCode;

    public function markPaid(): void
    {
        DB::transaction(function () {
            $order = $this->orderQuery()->lockForUpdate()->firstOrFail();
            if ($order->status_pembayaran !== 'menunggu' || $order->status_pesanan === 'dibatalkan') {
                return;
            }

            $payment = $order->pembayaran()->firstOrFail();
            $payment->update(['status' => 'dibayar', 'dibayar_at' => now()]);
            $order->update(['status_pembayaran' => 'dibayar']);
        });
    }

    public function render()
    {
        $order = $this->orderQuery()->with(['item.toko', 'pembayaran'])->first();
        abort_if($order === null, 404);
        $canPay = $order->status_pembayaran === 'menunggu' && $order->status_pesanan !== 'dibatalkan';

        return view('livewire.checkout-payment', [
            'order' => $order,
            'shops' => $order->item->unique('toko_id'),
            'qrImage' => $canPay ? QrisSimulator::generate($order->pembayaran->kode_qr) : null,
        ]);
    }

    private function orderQuery(): HasMany
    {
        $customer = Auth::guard('customer')->user();
        abort_unless($customer, 403);

        return $customer->pesanan()->where('kode_pesanan', $this->orderCode);
    }
}
