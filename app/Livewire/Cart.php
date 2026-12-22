<?php

namespace App\Livewire;

use App\Models\Customer;
use App\Services\CustomerCart;
use Illuminate\Support\Facades\Auth;
use Livewire\Component;

class Cart extends Component
{
    public function increase(int $productId, CustomerCart $cart): void
    {
        $this->resetErrorBag('cart');
        $cart->add($this->customer(), $productId);
        $this->dispatch('cart-updated');
    }

    public function decrease(int $productId, CustomerCart $cart): void
    {
        $this->resetErrorBag('cart');
        $cart->decrease($this->customer(), $productId);
        $this->dispatch('cart-updated');
    }

    public function remove(int $productId, CustomerCart $cart): void
    {
        $this->resetErrorBag('cart');
        $cart->remove($this->customer(), $productId);
        $this->dispatch('cart-updated');
    }

    public function render()
    {
        $lines = $this->customer()->keranjang()->with('produk.toko')->orderBy('id')->get();

        return view('livewire.cart', [
            'lines' => $lines,
            'total' => $lines->sum(fn ($line) => $line->subtotal()),
        ]);
    }

    private function customer(): Customer
    {
        $customer = Auth::guard('customer')->user();
        abort_unless($customer, 403);

        return $customer;
    }
}
