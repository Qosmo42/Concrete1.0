@component('layouts.dashboard', ['judul' => $judul])
    <div class="max-w-4xl space-y-4">
        <x-card>
            <form action="{{ route('backend.produk.update', $edit) }}" method="POST" enctype="multipart/form-data" class="space-y-5">
                @csrf
                @method('PUT')
                @include('backend.v_produk.fields', ['produk' => $edit])
                <div class="flex flex-wrap gap-2">
                    <x-button type="submit">Simpan Perubahan</x-button>
                    <a href="{{ route('backend.produk.index') }}" class="btn-secondary">Kembali</a>
                </div>
            </form>
        </x-card>

        <x-card>
            <h2 class="text-base font-semibold">Kelola foto tambahan</h2>
            <ul class="my-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                @forelse ($edit->fotoProduk as $gambar)
                    <li class="space-y-2">
                        <img src="{{ \App\Support\StorefrontProducts::photoUrl($gambar->foto) }}" alt="Foto tambahan {{ $loop->iteration }} untuk {{ $edit->nama_produk }}" loading="lazy" class="aspect-square w-full rounded-lg object-cover">
                        <form action="{{ route('backend.foto_produk.destroy', $gambar) }}" method="POST" onsubmit="return confirm('Yakin hapus foto ini?')">
                            @csrf
                            @method('DELETE')
                            <x-button type="submit" variant="danger">Hapus foto</x-button>
                        </form>
                    </li>
                @empty
                    <li class="col-span-full text-sm text-muted">Belum ada foto tambahan.</li>
                @endforelse
            </ul>
            <form action="{{ route('backend.foto_produk.store') }}" method="POST" enctype="multipart/form-data" class="space-y-3">
                @csrf
                <input type="hidden" name="produk_id" value="{{ $edit->id }}">
                <label for="foto-tambahan" class="block text-sm font-medium">Foto tambahan (maks. 1 MB per foto)</label>
                <input id="foto-tambahan" name="foto_produk[]" type="file" accept="image/jpeg,image/png,image/gif" multiple required class="form-field border-dashed">
                @foreach ($errors->get('foto_produk.*') as $messages)
                    @foreach ($messages as $message)
                        <p class="text-xs text-red-600">{{ $message }}</p>
                    @endforeach
                @endforeach
                <x-button type="submit" variant="secondary">Tambah Foto</x-button>
            </form>
        </x-card>
    </div>
@endcomponent
