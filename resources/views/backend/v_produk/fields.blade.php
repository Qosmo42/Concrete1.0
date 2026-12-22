<link rel="stylesheet" href="https://unpkg.com/trix@2/dist/trix.css">
<script src="https://unpkg.com/trix@2/dist/trix.umd.min.js" defer></script>

<x-input name="nama_produk" label="Nama Produk" :value="old('nama_produk', $produk?->nama_produk)" required maxlength="255" />

<div class="grid gap-4 sm:grid-cols-2">
    <div>
        <label for="kategori_id" class="mb-1 block text-sm font-medium">Kategori</label>
        <select id="kategori_id" name="kategori_id" required class="form-field">
            <option value="">Pilih kategori</option>
            @foreach ($kategori as $row)
                <option value="{{ $row->id }}" @selected((string) old('kategori_id', $produk?->kategori_id) === (string) $row->id)>{{ $row->nama_kategori }}</option>
            @endforeach
        </select>
        @error('kategori_id')
            <p class="mt-1 text-xs text-red-600">{{ $message }}</p>
        @enderror
    </div>

    <div>
        @if ($produk)
            <label for="status" class="mb-1 block text-sm font-medium">Status</label>
            <select id="status" name="status" required class="form-field">
                <option value="1" @selected((string) old('status', $produk->status) === '1')>Aktif</option>
                <option value="0" @selected((string) old('status', $produk->status) === '0')>Nonaktif</option>
            </select>
            @error('status')
                <p class="mt-1 text-xs text-red-600">{{ $message }}</p>
            @enderror
        @else
            <p class="mb-1 text-sm font-medium">Status</p>
            <x-badge color="gray">Nonaktif</x-badge>
            <p class="mt-1 text-xs text-muted">Aktifkan produk setelah disimpan.</p>
        @endif
    </div>
</div>

<div class="grid gap-4 sm:grid-cols-3">
    <x-input type="number" name="harga" label="Harga (Rp)" :value="old('harga', $produk?->harga)" required min="0" step="any" />
    <x-input type="number" name="stok" label="Stok" :value="old('stok', $produk?->stok)" required min="0" step="1" />
    <x-input type="number" name="berat" label="Berat (gram)" :value="old('berat', $produk?->berat)" required min="0" step="any" />
</div>

<div class="rounded-md border border-border bg-surface p-4">
    <p class="mb-3 text-sm font-semibold">Promo &amp; flash sale (opsional)</p>
    <div class="grid gap-4 sm:grid-cols-2">
        <x-input type="number" name="harga_promo" label="Harga promo (Rp)" :value="old('harga_promo', $produk?->harga_promo)" min="0" step="any" />
        <label class="mt-6 flex items-center gap-2 text-sm">
            <input type="hidden" name="is_flash_sale" value="0">
            <input type="checkbox" name="is_flash_sale" value="1" @checked(old('is_flash_sale', $produk?->is_flash_sale))> Tandai sebagai flash sale
        </label>
        <x-input type="datetime-local" name="promo_mulai" label="Promo mulai" :value="old('promo_mulai', optional($produk?->promo_mulai)->format('Y-m-d\TH:i'))" />
        <x-input type="datetime-local" name="promo_selesai" label="Promo selesai" :value="old('promo_selesai', optional($produk?->promo_selesai)->format('Y-m-d\TH:i'))" />
    </div>
    @error('harga_promo')
        <p class="mt-1 text-xs text-red-600">{{ $message }}</p>
    @enderror
    @error('promo_selesai')
        <p class="mt-1 text-xs text-red-600">{{ $message }}</p>
    @enderror
</div>

<div class="[&_trix-toolbar_[data-trix-button-group=file-tools]]:hidden">
    <label id="detail-label" for="detail-editor" class="mb-1 block text-sm font-medium">Detail Produk</label>
    <input type="hidden" name="detail" id="detail-input" value="{{ old('detail', $produk?->detail) }}">
    <trix-editor id="detail-editor" input="detail-input" aria-labelledby="detail-label" class="trix-content min-h-32 !rounded-md !border-border bg-white text-sm" required></trix-editor>
    @error('detail')
        <p class="mt-1 text-xs text-red-600">{{ $message }}</p>
    @enderror
</div>
<script>
    document.getElementById('detail-editor').addEventListener('trix-file-accept', event => event.preventDefault());
</script>

<div>
    <label for="foto" class="mb-1 block text-sm font-medium">Foto Utama (maks. 1 MB)</label>
    @if ($produk)
        <img src="{{ \App\Support\StorefrontProducts::photoUrl($produk->foto ?: 'img-default.jpg') }}" alt="Foto utama {{ $produk->nama_produk }}" class="mb-2 h-24 w-24 rounded-lg object-cover">
        <p class="mb-1 text-xs text-muted">Kosongkan untuk mempertahankan foto saat ini.</p>
    @endif
    <input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/gif" @required(!$produk) class="form-field border-dashed">
    @error('foto')
        <p class="mt-1 text-xs text-red-600">{{ $message }}</p>
    @enderror
</div>
