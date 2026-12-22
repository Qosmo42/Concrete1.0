@component('layouts.storefront', ['judul' => 'Pembayaran'])
    @livewire('checkout-payment', ['orderCode' => $orderCode])
@endcomponent
