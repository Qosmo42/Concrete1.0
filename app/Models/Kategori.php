<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Kategori extends Model
{
    public $timestamps = false;
    protected $table = "kategori";
    protected $fillable = ['nama_kategori', 'slug', 'icon'];

    public function produk()
    {
        return $this->hasMany(Produk::class);
    }
}

