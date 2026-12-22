@component('layouts.dashboard', ['judul' => 'Ubah Kupon'])
    <x-card class="max-w-xl">
        <form action="{{ route('backend.kupon.update', $kupon) }}" method="POST" class="space-y-5">
            @csrf
            @method('PUT')
            @include('admin.kupon.fields', ['kupon' => $kupon])
            <div class="flex flex-wrap gap-2">
                <x-button type="submit">Simpan Perubahan</x-button>
                <a href="{{ route('backend.kupon.index') }}" class="btn-secondary">Kembali</a>
            </div>
        </form>
    </x-card>
@endcomponent
