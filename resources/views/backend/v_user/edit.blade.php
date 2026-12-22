@component('layouts.dashboard', ['judul' => $judul])
    <x-card class="max-w-3xl">
        <form action="{{ route('backend.user.update', $edit->id) }}" method="post" enctype="multipart/form-data" class="space-y-5">
            @csrf
            @method('put')

            <div class="grid items-start gap-5 sm:grid-cols-2">
                <x-input name="nama" label="Nama" :value="old('nama', $edit->nama)" required maxlength="255" />
                <x-input name="email" type="email" label="Email" :value="old('email', $edit->email)" required maxlength="255" />
                <x-input name="hp" type="tel" label="Nomor HP" :value="old('hp', $edit->hp)" inputmode="numeric" required minlength="10" maxlength="13" />
                <div>
                    <label for="role" class="mb-1 block text-sm font-medium">Role</label>
                    <select id="role" name="role" required class="form-field">
                        <option value="1" @selected((string) old('role', $edit->role) === '1')>Admin</option>
                        <option value="0" @selected((string) old('role', $edit->role) === '0')>Seller</option>
                    </select>
                    @error('role')
                        <p class="mt-1 text-xs text-red-600" role="alert">{{ $message }}</p>
                    @enderror
                </div>
                <div>
                    <label for="status" class="mb-1 block text-sm font-medium">Status</label>
                    <select id="status" name="status" required class="form-field">
                        <option value="1" @selected((string) old('status', $edit->status) === '1')>Aktif</option>
                        <option value="0" @selected((string) old('status', $edit->status) === '0')>Nonaktif</option>
                    </select>
                    @error('status')
                        <p class="mt-1 text-xs text-red-600" role="alert">{{ $message }}</p>
                    @enderror
                </div>
                <div x-data="{ preview: null }">
                    @php($photo = asset('storage/img-user/'.($edit->foto ?: 'img-default.jpg')))
                    <img src="{{ $photo }}" data-original="{{ $photo }}" x-bind:src="preview ?? $el.dataset.original" alt="Foto pengguna" width="80" height="80" class="mb-3 h-20 w-20 rounded-full object-cover">
                    <x-input name="foto" type="file" label="Ganti foto (opsional)" accept="image/jpeg,image/png,image/gif" aria-describedby="foto-info"
                        x-on:change="if (preview) URL.revokeObjectURL(preview); preview = $event.target.files.length ? URL.createObjectURL($event.target.files[0]) : null" />
                    <p id="foto-info" class="mt-1 text-xs text-muted">JPG, PNG, atau GIF, maksimal 1 MB. Kosongkan untuk mempertahankan foto lama.</p>
                </div>
            </div>

            <div class="flex flex-wrap gap-2 border-t border-border pt-4">
                <x-button type="submit">Simpan perubahan</x-button>
                <a href="{{ route('backend.user.index') }}" class="btn-secondary">Kembali</a>
            </div>
        </form>
    </x-card>
@endcomponent
