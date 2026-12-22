<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Kupon extends Model
{
    protected $table = 'kupon';
    protected $fillable = [
        'kode',
        'tipe',
        'nilai',
        'minimum_belanja',
        'kuota_total',
        'kuota_terpakai',
        'mulai',
        'selesai',
        'aktif',
    ];
    protected $casts = [
        'mulai' => 'datetime',
        'selesai' => 'datetime',
        'aktif' => 'boolean',
    ];

    public function isValidFor(float $subtotal): bool
    {
        $now = now();
        if (! $this->aktif) {
            return false;
        }
        if ($this->kuota_terpakai >= $this->kuota_total) {
            return false;
        }
        if ($this->mulai && $now->lt($this->mulai)) {
            return false;
        }
        if ($this->selesai && $now->gt($this->selesai)) {
            return false;
        }
        if ($subtotal < $this->minimum_belanja) {
            return false;
        }

        return true;
    }

    public function discountFor(float $subtotal): float
    {
        $discount = $this->tipe === 'persen'
            ? $subtotal * ($this->nilai / 100)
            : $this->nilai;

        return min($discount, $subtotal);
    }
}
