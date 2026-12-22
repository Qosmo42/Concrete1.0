<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\Pesanan;
use App\Models\Produk;
use Illuminate\Validation\ValidationException;

class PlaceOrder
{
    public function __construct(
        private CustomerCart $cart,
        private ProductPricing $pricing,
        private CouponRedemption $coupons,
    ) {
    }

    public function create(Customer $customer, array $details): Pesanan
    {
        return $this->cart->transaction($customer, function () use ($customer, $details) {
            $lines = $customer->keranjang()->orderBy('produk_id')->get();
            if ($lines->isEmpty()) {
                throw ValidationException::withMessages(['checkout' => 'Keranjangmu masih kosong.']);
            }

            $products = Produk::with('toko')
                ->whereKey($lines->pluck('produk_id')->all())
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $items = [];
            $total = 0;
            foreach ($lines as $line) {
                $product = $products->get($line->produk_id);
                if (! $product || ! $product->status || ! $product->toko->isApproved()) {
                    throw ValidationException::withMessages([
                        'checkout' => 'Ada produk yang tidak lagi tersedia. Periksa kembali keranjangmu.',
                    ]);
                }
                if ($product->stok < $line->qty) {
                    throw ValidationException::withMessages([
                        'checkout' => "Stok {$product->nama_produk} tidak cukup. Sesuaikan jumlahnya di keranjang.",
                    ]);
                }

                $unitPrice = $this->pricing->quote($product)['price'];
                $subtotal = $unitPrice * $line->qty;
                $items[] = [
                    'produk_id' => $product->id,
                    'toko_id' => $product->toko_id,
                    'nama_produk' => $product->nama_produk,
                    'harga_satuan' => $unitPrice,
                    'qty' => $line->qty,
                    'subtotal' => $subtotal,
                    'status_item' => 'diproses',
                ];
                $total += $subtotal;
            }

            $kuponId = null;
            $diskonKupon = 0.0;
            $kodeKupon = trim((string) ($details['kode_kupon'] ?? ''));
            unset($details['kode_kupon']);
            if ($kodeKupon !== '') {
                $redeemed = $this->coupons->redeem($kodeKupon, $total);
                $kuponId = $redeemed['kupon_id'];
                $diskonKupon = $redeemed['diskon'];
                $total = max(0, $total - $diskonKupon);
            }

            $code = Pesanan::generateKode();
            $order = $customer->pesanan()->create($details + [
                'kode_pesanan' => $code,
                'total' => $total,
                'kupon_id' => $kuponId,
                'diskon_kupon' => $diskonKupon,
                'status_pembayaran' => 'menunggu',
                'status_pesanan' => 'diproses',
            ]);
            $order->item()->createMany($items);
            foreach ($items as $item) {
                $products[$item['produk_id']]->decrement('stok', $item['qty']);
            }

            $amount = rtrim(rtrim(number_format($total, 2, '.', ''), '0'), '.');
            $order->pembayaran()->create([
                'metode' => 'qris_simulasi',
                'kode_qr' => "RAKITA|{$code}|{$amount}",
                'status' => 'pending',
            ]);
            $customer->keranjang()->delete();

            return $order;
        });
    }
}
