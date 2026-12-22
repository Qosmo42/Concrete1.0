<?php

namespace Database\Seeders;

// use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;
use App\Models\User;
use App\Models\Kategori;
use App\Models\Toko;
use App\Models\Produk;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $admin = User::create([
            'nama' => 'Administrator',
            'email' => 'admin@admin.com',
            'role' => User::ROLE_ADMIN,
            'status' => 1,
            'hp' => '0812345678901',
            'password' => bcrypt('P@55word'),
        ]);
        $seller = User::create([
            'nama' => 'Sopian Aji',
            'email' => 'sopianaji@admin.com',
            'role' => User::ROLE_SELLER,
            'status' => 1,
            'hp' => '0812345678902',
            'password' => bcrypt('P@55word'),
        ]);

        #data kategori
        $kategoriList = ['Brownies', 'Combro', 'Dawet', 'Mochi', 'Wingko'];
        $kategori = collect($kategoriList)->mapWithKeys(function ($nama) {
            return [$nama => Kategori::create([
                'nama_kategori' => $nama,
                'slug' => Str::slug($nama),
            ])];
        });

        #toko contoh, sudah di-approve admin
        $toko = Toko::create([
            'user_id' => $seller->id,
            'nama_toko' => 'Singkong Kita',
            'slug' => 'singkong-kita',
            'deskripsi' => 'UMKM olahan singkong & jajanan tradisional.',
            'alamat' => 'Jakarta',
            'status' => Toko::STATUS_APPROVED,
        ]);

        #produk contoh
        $produkList = [
            ['Dawet Daun Singkong', 'Dawet'],
            ['Comro Frozen isi Oncom', 'Combro'],
            ['Wingko Singkong Cokelat', 'Wingko'],
            ['Mochi Singkong Keju', 'Mochi'],
        ];
        foreach ($produkList as [$nama, $kat]) {
            Produk::create([
                'toko_id' => $toko->id,
                'kategori_id' => $kategori[$kat]->id,
                'user_id' => $seller->id,
                'status' => 1,
                'nama_produk' => $nama,
                'slug' => Str::slug($nama) . '-' . Str::random(5),
                'detail' => "<p>{$nama} buatan rumahan, segar dan berkualitas.</p>",
                'harga' => rand(15, 40) * 1000,
                'stok' => rand(10, 50),
                'berat' => 250,
                'foto' => 'img-default.jpg',
            ]);
        }
    }
}
