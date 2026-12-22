<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Keranjang extends Model
{
    protected $table = 'keranjang';
    protected $fillable = ['customer_id', 'produk_id', 'qty'];

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function produk()
    {
        return $this->belongsTo(Produk::class);
    }

    public function subtotal(): float
    {
        return $this->qty * app(\App\Services\ProductPricing::class)->quote($this->produk)['price'];
    }
}
