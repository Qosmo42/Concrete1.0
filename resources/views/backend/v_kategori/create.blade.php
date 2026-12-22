@component('layouts.dashboard', ['judul' => $judul])
    <x-card class="max-w-xl">
        <form action="{{ route('backend.kategori.store') }}" method="POST" enctype="multipart/form-data" class="space-y-4">
            @csrf
            @include('backend.v_kategori.fields', ['kategori' => null])
            <div class="flex flex-wrap gap-2">
                <x-button type="submit">Simpan Kategori</x-button>
                <a href="{{ route('backend.kategori.index') }}" class="btn-secondary">Kembali</a>
            </div>
        </form>
    </x-card>
@endcomponent
