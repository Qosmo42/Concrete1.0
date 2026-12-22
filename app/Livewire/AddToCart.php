<?php

namespace App\Livewire;

use App\Models\Produk;
use App\Services\CustomerCart;
use Illuminate\Support\Facades\Auth;
use Livewire\Attributes\Locked;
use Livewire\Component;

class AddToCart extends Component
{
    #[Locked]
    public int $productId;

    #[Locked]
    public string $productSlug;

    #[Locked]
    public bool $soldOut;

    public bool $added = false;

    public function mount(Produk $product): void
    {
        $this->productId = $product->id;
        $this->productSlug = $product->slug;
        $this->soldOut = $product->stok < 1;
    }

    public function add(CustomerCart $cart): void
    {
        $customer = Auth::guard('customer')->user();
        if (! $customer) {
            redirect()->setIntendedUrl(route('storefront.product', $this->productSlug));
            $this->redirectRoute('customer.login');

            return;
        }

        $this->added = false;
        $this->resetErrorBag('cart');
        $cart->add($customer, $this->productId);
        $this->added = true;
        $this->dispatch('cart-updated');
    }

    public function render()
    {
        return view('livewire.add-to-cart');
    }
}
