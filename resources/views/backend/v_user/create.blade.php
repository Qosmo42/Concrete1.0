@component('layouts.dashboard', ['judul' => $sub])
    <x-card class="max-w-3xl">
        <form action="{{ route('backend.user.store') }}" method="post" enctype="multipart/form-data" class="space-y-5">
            @csrf

            <div class="grid items-start gap-5 sm:grid-cols-2">
                <x-input name="nama" label="Nama" :value="old('nama')" required maxlength="255" />
                <x-input name="email" type="email" label="Email" :value="old('email')" required maxlength="255" />
                <x-input name="hp" type="tel" label="Nomor HP" :value="old('hp')" inputmode="numeric" required minlength="10" maxlength="13" />
                <div>
                    <label for="role" class="mb-1 block text-sm font-medium">Role</label>
                    <select id="role" name="role" required class="form-field">
                        <option value="">Pilih role</option>
                        <option value="1" @selected(old('role') === '1')>Admin</option>
                        <option value="0" @selected(old('role') === '0')>Seller</option>
                    </select>
                    @error('role')
                        <p class="mt-1 text-xs text-red-600" role="alert">{{ $message }}</p>
                    @enderror
                </div>
                <div>
                    <label for="status" class="mb-1 block text-sm font-medium">Status awal</label>
                    <select id="status" disabled aria-describedby="status-info" class="form-field">
                        <option value="0">Nonaktif</option>
                    </select>
                    <p id="status-info" class="mt-1 text-xs text-muted">Akun baru nonaktif. Aktifkan akun dari halaman ubah pengguna.</p>
                </div>
                <div x-data="{ preview: null }">
                    <img x-show="preview" x-bind:src="preview" alt="Pratinjau foto pengguna" width="80" height="80" class="mb-3 h-20 w-20 rounded-full object-cover" style="display: none">
                    <x-input name="foto" type="file" label="Foto (opsional)" accept="image/jpeg,image/png,image/gif" aria-describedby="foto-info"
                        x-on:change="if (preview) URL.revokeObjectURL(preview); preview = $event.target.files.length ? URL.createObjectURL($event.target.files[0]) : null" />
                    <p id="foto-info" class="mt-1 text-xs text-muted">JPG, PNG, atau GIF, maksimal 1 MB.</p>
                </div>
                <div>
                    <x-input name="password" type="password" label="Kata sandi" autocomplete="new-password" aria-describedby="password-info" required minlength="4" />
                    <p id="password-info" class="mt-1 text-xs text-muted">Gunakan huruf besar, huruf kecil, angka, dan simbol.</p>
                </div>
                <x-input name="password_confirmation" type="password" label="Ulangi kata sandi" autocomplete="new-password" required />
            </div>

            <div class="flex flex-wrap gap-2 border-t border-border pt-4">
                <x-button type="submit">Simpan</x-button>
                <a href="{{ route('backend.user.index') }}" class="btn-secondary">Kembali</a>
            </div>
        </form>
    </x-card>
@endcomponent
