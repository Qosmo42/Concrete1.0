@component('layouts.dashboard', ['judul' => $judul])
    <x-card class="max-w-xl">
        <p class="mb-4 text-sm text-muted">Pilih rentang tanggal pendaftaran untuk mencetak laporan pengguna.</p>

        <form action="{{ route('backend.laporan.cetakuser') }}" method="post" target="_blank" class="space-y-4">
            @csrf
            <div class="grid gap-4 sm:grid-cols-2">
                <x-input name="tanggal_awal" type="date" label="Tanggal awal" :value="old('tanggal_awal')" required />
                <x-input name="tanggal_akhir" type="date" label="Tanggal akhir" :value="old('tanggal_akhir')" required />
            </div>
            <x-button type="submit">Cetak laporan</x-button>
        </form>
    </x-card>
@endcomponent
