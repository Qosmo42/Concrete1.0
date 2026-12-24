<x-filament-panels::page>
    <div class="collectiva-admin-settings">
        <x-filament::section heading="Informasi akun" description="Perbarui identitas akun administrator.">
            <div class="collectiva-admin-section-content">
                <p>Nama dan alamat email dikelola di Profil Saya.</p>
                <x-filament::button tag="a" :href="\App\Filament\Admin\Pages\AdminProfile::getUrl()">Buka Profil Saya</x-filament::button>
            </div>
        </x-filament::section>
        <x-filament::section heading="Keamanan akun" description="Kata sandi dan autentikasi dua faktor.">
            <div class="collectiva-admin-section-content">
                <x-filament::badge color="success">2FA wajib</x-filament::badge>
                <p>Administrator wajib mengaktifkan autentikasi dua faktor. Pengelolaan kata sandi dan kode pemulihan tersedia di Keamanan Akun.</p>
                <x-filament::button tag="a" :href="\App\Filament\Admin\Pages\AdminAccountSecurity::getUrl()">Buka Keamanan Akun</x-filament::button>
            </div>
        </x-filament::section>
        <x-filament::section heading="Tampilan" description="Pilih tema sesuai perangkat.">
            <p>Gunakan pemilih tema di bilah atas untuk memilih tampilan terang, gelap, atau mengikuti sistem.</p>
        </x-filament::section>
    </div>
</x-filament-panels::page>
