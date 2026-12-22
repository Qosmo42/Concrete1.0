@component('layouts.dashboard', ['judul' => 'Tambah Kupon'])
    <x-card class="max-w-xl">
        <form action="{{ route('backend.kupon.store') }}" method="POST" class="space-y-5">
            @csrf
            @include('admin.kupon.fields', ['kupon' => null])
            <div class="flex flex-wrap gap-2">
                <x-button type="submit">Simpan Kupon</x-button>
                <a href="{{ route('backend.kupon.index') }}" class="btn-secondary">Kembali</a>
            </div>
        </form>
    </x-card>
@endcomponent
