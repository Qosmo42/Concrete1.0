<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Pesanan extends Model
{
    protected $table = 'pesanan';
    protected $fillable = [
        'customer_id',
        'kode_pesanan',
        'alamat_kirim',
        'catatan',
        'total',
        'status_pembayaran',
        'status_pesanan',
        'kupon_id',
        'diskon_kupon',
    ];

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function item()
    {
        return $this->hasMany(PesananItem::class, 'pesanan_id');
    }

    public function pembayaran()
    {
        return $this->hasOne(Pembayaran::class);
    }

    public static function generateKode(): string
    {
        return 'RK' . now()->format('ymd') . strtoupper(substr(uniqid(), -6));
    }
}
