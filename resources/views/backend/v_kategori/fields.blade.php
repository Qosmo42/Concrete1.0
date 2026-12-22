<x-input name="nama_kategori" label="Nama Kategori" :value="old('nama_kategori', $kategori?->nama_kategori)" required maxlength="255" />
@error('slug')
    <p class="text-xs text-red-600">{{ $message }}</p>
@enderror

<div>
    <label for="icon" class="mb-1 block text-sm font-medium">Ikon Kategori (opsional, maks. 2 MB)</label>
    @if ($kategori?->icon)
        <img src="{{ asset('storage/' . $kategori->icon) }}" alt="Ikon {{ $kategori->nama_kategori }}" width="56" height="56" class="mb-2 h-14 w-14 rounded-lg object-cover">
        <p class="mb-1 text-xs text-muted">Kosongkan untuk mempertahankan ikon saat ini.</p>
    @endif
    <input id="icon" name="icon" type="file" accept="image/jpeg,image/png,image/webp" class="form-field border-dashed">
    @error('icon')
        <p class="mt-1 text-xs text-red-600">{{ $message }}</p>
    @enderror
</div>
