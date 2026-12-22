<x-input name="nama_toko" label="Nama toko" :value="old('nama_toko')" required maxlength="150" />
<x-input name="alamat" label="Alamat toko" :value="old('alamat')" autocomplete="street-address" required maxlength="255" />
<div>
    <label for="deskripsi" class="mb-1 block text-sm font-medium">Deskripsi toko</label>
    <textarea id="deskripsi" name="deskripsi" required maxlength="2000" rows="4" class="block w-full rounded-md border border-border bg-white px-3 py-2 text-base sm:text-sm" @error('deskripsi') aria-invalid="true" aria-describedby="deskripsi-error" @enderror>{{ old('deskripsi') }}</textarea>
    @error('deskripsi')
        <p id="deskripsi-error" class="mt-1 text-sm text-red-700">{{ $message }}</p>
    @enderror
</div>
<x-input name="logo" type="file" label="Logo toko (opsional, maks. 2 MB)" accept="image/jpeg,image/png,image/webp" />
