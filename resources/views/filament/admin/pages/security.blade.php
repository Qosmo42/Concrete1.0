<x-filament-panels::page>
    <x-filament::section heading="Kata sandi" description="Kelola akses administrator dengan aman.">
        <p>Gunakan kata sandi yang kuat. Pilih “Ubah kata sandi” dan masukkan kata sandi saat ini untuk memperbaruinya.</p>
    </x-filament::section>
    <x-filament::section heading="Autentikasi dua faktor" description="Wajib untuk setiap administrator.">
        <x-filament::badge color="success">Aktif</x-filament::badge>
        <p>Autentikasi dua faktor aktif dan wajib untuk akun administrator. Kode dari aplikasi autentikator diperlukan saat masuk.</p>
        @if ($this->hasFreshPasswordConfirmation())
            <x-filament::button class="mt-4" type="button" color="gray" wire:click="revealRecoveryCodes">Lihat kode pemulihan</x-filament::button>
            @if ($this->showRecoveryCodes)
                <ul class="mt-2 list-inside list-disc" aria-label="Kode pemulihan">
                    @foreach ($this->admin()->recoveryCodes() as $code)
                        <li><code>{{ $code }}</code></li>
                    @endforeach
                </ul>
            @endif
            <form class="mt-3" method="POST" action="{{ route('two-factor.regenerate-recovery-codes') }}">@csrf
                <x-filament::button type="submit" color="gray">Buat ulang kode pemulihan</x-filament::button>
            </form>
        @else
            <p class="mt-2">Konfirmasi kata sandi diperlukan sebelum melihat atau membuat ulang kode pemulihan.</p>
            <a class="font-semibold text-primary-600 underline dark:text-primary-400" href="{{ route('password.confirm') }}">Konfirmasi kata sandi</a>
        @endif
    </x-filament::section>
</x-filament-panels::page>
