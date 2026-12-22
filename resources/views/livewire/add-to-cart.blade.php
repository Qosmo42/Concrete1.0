<div>
    <x-button wire:click="add" wire:loading.attr="disabled" wire:target="add" :disabled="$soldOut" class="w-full disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
        {{ $soldOut ? 'Stok habis' : 'Tambah ke keranjang' }}
    </x-button>
    @if ($added)
        <p class="mt-2 text-sm" role="status">Produk ditambahkan ke keranjang.</p>
    @endif
    @error('cart')
        <p class="mt-2 text-sm text-red-700" role="alert">{{ $message }}</p>
    @enderror
</div>
