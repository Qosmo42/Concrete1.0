<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PesananItem extends Model
{
    protected $table = 'pesanan_item';
    protected $fillable = [
        'pesanan_id',
        'produk_id',
        'toko_id',
        'nama_produk',
        'harga_satuan',
        'qty',
        'subtotal',
        'status_item',
    ];

    public function pesanan()
    {
        return $this->belongsTo(Pesanan::class, 'pesanan_id');
    }

    public function produk()
    {
        return $this->belongsTo(Produk::class);
    }

    public function toko()
    {
        return $this->belongsTo(Toko::class);
    }
}
