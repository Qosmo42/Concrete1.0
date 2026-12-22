<?php

namespace App\Livewire;

use Illuminate\Support\Facades\Auth;
use Livewire\Attributes\On;
use Livewire\Component;

class CartIndicator extends Component
{
    #[On('cart-updated')]
    public function refreshCart(): void
    {
        // Rendering reads the current quantity from the authenticated customer's cart.
    }

    public function render()
    {
        return view('livewire.cart-indicator', [
            'count' => Auth::guard('customer')->user()?->keranjang()->sum('qty') ?? 0,
        ]);
    }
}
