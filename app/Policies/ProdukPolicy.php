<?php

namespace App\Policies;

use App\Models\Produk;
use App\Models\User;

class ProdukPolicy
{
    public function view(User $user, Produk $produk): bool
    {
        return $user->isAdmin() || $produk->toko->user_id === $user->id;
    }

    public function update(User $user, Produk $produk): bool
    {
        return $user->isAdmin() || $produk->toko->user_id === $user->id;
    }

    public function delete(User $user, Produk $produk): bool
    {
        return $user->isAdmin() || $produk->toko->user_id === $user->id;
    }
}
