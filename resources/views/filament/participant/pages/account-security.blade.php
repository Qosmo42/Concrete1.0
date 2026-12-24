<x-filament-panels::page>
    <x-filament::section heading="Kata sandi" description="Jaga akses akunmu tetap aman.">
        <div class="collectiva-section-content"><p>Gunakan kata sandi yang aman. Kata sandi saat ini wajib dikonfirmasi saat mengubahnya.</p>{{ $this->changePasswordAction }}</div>
    </x-filament::section>

    @if ($this->canManageTwoFactor())
        <x-filament::section heading="Autentikasi dua faktor" description="Perlindungan tambahan saat masuk ke akun.">
            <div class="collectiva-section-content">
            @if ($this->user()->hasEnabledTwoFactorAuthentication())
                <x-filament::badge color="success">Aktif</x-filament::badge>
                <p>Autentikasi dua faktor aktif. Kode dari aplikasi autentikator diperlukan saat masuk.</p>
                @if ($this->hasFreshPasswordConfirmation())
                    <x-filament::button class="mt-4" type="button" color="gray" wire:click="revealRecoveryCodes">Lihat kode pemulihan</x-filament::button>
                    @if ($this->showRecoveryCodes)
                        <ul class="mt-2 list-inside list-disc" aria-label="Kode pemulihan">
                            @foreach ($this->user()->recoveryCodes() as $code)
                                <li><code>{{ $code }}</code></li>
                            @endforeach
                        </ul>
                    @endif
                    <form class="mt-3" method="POST" action="{{ route('two-factor.regenerate-recovery-codes') }}">@csrf
                        <x-filament::button type="submit" color="gray">Buat ulang kode pemulihan</x-filament::button>
                    </form>
                @else
                    <p class="mt-2">Konfirmasi kata sandi diperlukan sebelum melihat kode pemulihan.</p>
                    <a class="font-semibold text-primary-600 underline" href="{{ route('password.confirm') }}">Konfirmasi kata sandi</a>
                @endif
                <form class="mt-4" method="POST" action="{{ route('two-factor.disable') }}">@csrf @method('DELETE')
                    <x-filament::button type="submit" color="danger" onclick="return confirm('Nonaktifkan autentikasi dua faktor?')">Nonaktifkan autentikasi dua faktor</x-filament::button>
                </form>
            @elseif ($this->twoFactorPending())
                <x-filament::badge color="warning">Pengaturan belum selesai</x-filament::badge>
                <p>Pengaturan dua faktor belum selesai. Pindai kode QR dan konfirmasi kode dari aplikasi autentikator.</p>
                @if ($this->hasFreshPasswordConfirmation())
                    <div class="mt-4 max-w-48" aria-label="Kode QR autentikasi dua faktor">{!! $this->user()->twoFactorQrCodeSvg() !!}</div>
                    <form class="mt-4 flex flex-col gap-2" method="POST" action="{{ route('two-factor.confirm') }}">@csrf
                        <label for="two-factor-code" class="font-semibold">Kode autentikasi</label>
                        <input id="two-factor-code" name="code" inputmode="numeric" autocomplete="one-time-code" required class="fi-input block w-full max-w-xs rounded-lg border p-2" />
                        <x-filament::button type="submit">Konfirmasi dua faktor</x-filament::button>
                    </form>
                @else
                    <a class="font-semibold text-primary-600 underline" href="{{ route('password.confirm') }}">Konfirmasi kata sandi untuk melanjutkan</a>
                @endif
                <form class="mt-4" method="POST" action="{{ route('two-factor.disable') }}">@csrf @method('DELETE')
                    <x-filament::button type="submit" color="gray">Batalkan pengaturan</x-filament::button>
                </form>
            @else
                <x-filament::badge color="gray">Belum aktif</x-filament::badge>
                <p>Tambahkan perlindungan ekstra untuk akunmu.</p>
                <form class="mt-4" method="POST" action="{{ route('two-factor.enable') }}">@csrf
                    <x-filament::button type="submit">Aktifkan autentikasi dua faktor</x-filament::button>
                </form>
            @endif
            </div>
        </x-filament::section>
    @endif
</x-filament-panels::page>
