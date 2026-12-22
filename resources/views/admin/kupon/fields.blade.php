<x-input name="kode" label="Kode kupon" :value="old('kode', $kupon?->kode)" required maxlength="40" class="uppercase" />

<div class="grid gap-4 sm:grid-cols-2">
    <div>
        <label for="tipe" class="mb-1 block text-sm font-medium">Tipe diskon</label>
        <select id="tipe" name="tipe" required class="form-field">
            <option value="persen" @selected(old('tipe', $kupon?->tipe) === 'persen')>Persen (%)</option>
            <option value="tetap" @selected(old('tipe', $kupon?->tipe) === 'tetap')>Potongan tetap (Rp)</option>
        </select>
        @error('tipe')
            <p class="mt-1 text-xs text-red-600">{{ $message }}</p>
        @enderror
    </div>
    <x-input type="number" name="nilai" label="Nilai" :value="old('nilai', $kupon?->nilai)" required min="0" step="any" />
</div>

<div class="grid gap-4 sm:grid-cols-2">
    <x-input type="number" name="minimum_belanja" label="Minimum belanja (Rp)" :value="old('minimum_belanja', $kupon?->minimum_belanja ?? 0)" min="0" step="any" />
    <x-input type="number" name="kuota_total" label="Kuota total" :value="old('kuota_total', $kupon?->kuota_total)" required min="1" step="1" />
</div>

<div class="grid gap-4 sm:grid-cols-2">
    <x-input type="datetime-local" name="mulai" label="Mulai" :value="old('mulai', optional($kupon?->mulai)->format('Y-m-d\TH:i'))" />
    <x-input type="datetime-local" name="selesai" label="Selesai" :value="old('selesai', optional($kupon?->selesai)->format('Y-m-d\TH:i'))" />
</div>

<label class="flex items-center gap-2 text-sm">
    <input type="hidden" name="aktif" value="0">
    <input type="checkbox" name="aktif" value="1" @checked(old('aktif', $kupon?->aktif ?? true))> Aktifkan kupon
</label>
