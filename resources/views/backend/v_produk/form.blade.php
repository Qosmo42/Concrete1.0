@component('layouts.dashboard', ['judul' => $judul])
    <x-card class="max-w-xl">
        <form action="{{ route('backend.laporan.cetakproduk') }}" method="POST" target="_blank" class="space-y-4">
            @csrf
            <div class="grid gap-4 sm:grid-cols-2">
                <x-input type="date" name="tanggal_awal" label="Tanggal Awal" :value="old('tanggal_awal')" required />
                <x-input type="date" name="tanggal_akhir" label="Tanggal Akhir" :value="old('tanggal_akhir')" required />
            </div>
            <x-button type="submit">Cetak Laporan</x-button>
        </form>
    </x-card>
@endcomponent
