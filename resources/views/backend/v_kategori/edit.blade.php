@component('layouts.dashboard', ['judul' => $judul])
    <x-card class="max-w-xl">
        <form action="{{ route('backend.kategori.update', $edit) }}" method="POST" enctype="multipart/form-data" class="space-y-4">
            @csrf
            @method('PUT')
            @include('backend.v_kategori.fields', ['kategori' => $edit])
            <div class="flex flex-wrap gap-2">
                <x-button type="submit">Simpan Perubahan</x-button>
                <a href="{{ route('backend.kategori.index') }}" class="btn-secondary">Kembali</a>
            </div>
        </form>
    </x-card>
@endcomponent
