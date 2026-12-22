<?php

namespace App\Policies;

use App\Models\Toko;
use App\Models\User;

class TokoPolicy
{
    public function update(User $user, Toko $toko): bool
    {
        return $user->isAdmin() || $toko->user_id === $user->id;
    }

    public function approve(User $user, Toko $toko): bool
    {
        return $user->isAdmin();
    }
}
