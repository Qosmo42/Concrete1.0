<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Produk extends Model
{
    public $timestamps = true;
    protected $table = "produk";
    protected $fillable = [
        'toko_id',
        'kategori_id',
        'user_id',
        'status',
        'nama_produk',
        'slug',
        'detail',
        'harga',
        'harga_promo',
        'promo_mulai',
        'promo_selesai',
        'is_flash_sale',
        'stok',
        'berat',
        'foto',
    ];

    protected $casts = [
        'promo_mulai' => 'datetime',
        'promo_selesai' => 'datetime',
        'is_flash_sale' => 'boolean',
    ];

    public function kategori()
    {
        return $this->belongsTo(Kategori::class);
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function toko()
    {
        return $this->belongsTo(Toko::class);
    }

    public function fotoProduk()
    {
        return $this->hasMany(FotoProduk::class);
    }

    public function reviews()
    {
        return $this->hasMany(Review::class, 'produk_id');
    }

    public function pricing(): array
    {
        return app(\App\Services\ProductPricing::class)->quote($this);
    }
}

