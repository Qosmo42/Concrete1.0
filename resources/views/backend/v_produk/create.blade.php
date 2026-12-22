@component('layouts.dashboard', ['judul' => $judul])
    <x-card class="max-w-4xl">
        <form action="{{ route('backend.produk.store') }}" method="POST" enctype="multipart/form-data" class="space-y-5">
            @csrf
            @include('backend.v_produk.fields', ['produk' => null])
            <div class="flex flex-wrap gap-2">
                <x-button type="submit">Simpan Produk</x-button>
                <a href="{{ route('backend.produk.index') }}" class="btn-secondary">Kembali</a>
            </div>
        </form>
    </x-card>
@endcomponent
