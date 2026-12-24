<x-filament-panels::page>
    <nav class="collectiva-actions" aria-label="Pengaturan akun terkait">
        <x-filament::button tag="a" color="gray" :href="\App\Filament\Participant\Pages\ProfilePage::getUrl()">Profil Saya</x-filament::button>
        <x-filament::button tag="a" color="gray" :href="\App\Filament\Participant\Pages\AccountSecurity::getUrl()">Keamanan Akun</x-filament::button>
    </nav>
    <div class="collectiva-settings-grid">
        <x-filament::section heading="Akun Google" description="Hubungkan akun Google melalui proses masuk yang aman.">
            <div class="collectiva-section-content">
                @if ($this->googleLinked())
                    <x-filament::badge color="success">Terhubung</x-filament::badge>
                    <p>Akun Google sudah terhubung.</p>
                @elseif ($this->googleLinkAvailable())
                    <x-filament::badge color="gray">Belum terhubung</x-filament::badge>
                    <p>Penghubungan dilakukan setelah masuk ke akun ini. Alamat email yang sama tidak dihubungkan otomatis.</p>
                    <x-filament::button tag="a" :href="route('oauth.link', ['provider' => 'google'])">Hubungkan Google</x-filament::button>
                @else
                    <x-filament::badge color="gray">Belum terhubung</x-filament::badge>
                    <p>Penghubungan akun Google belum tersedia.</p>
                @endif
            </div>
        </x-filament::section>
        <x-filament::section heading="Tampilan" description="Pilih tema yang nyaman untuk perangkatmu.">
            <div x-data="{ mode: localStorage.getItem('filament:theme:mode') || 'light', choose(value) { this.mode = value; localStorage.setItem('filament:theme:mode', value); localStorage.setItem('appearance', value); window.location.reload(); } }" class="collectiva-theme-options" role="group" aria-label="Pilihan tampilan">
                <button type="button" x-on:click="choose('light')" x-bind:aria-pressed="mode === 'light'"><span class="collectiva-theme-preview is-light" aria-hidden="true"></span>Terang</button>
                <button type="button" x-on:click="choose('dark')" x-bind:aria-pressed="mode === 'dark'"><span class="collectiva-theme-preview is-dark" aria-hidden="true"></span>Gelap</button>
                <button type="button" x-on:click="choose('system')" x-bind:aria-pressed="mode === 'system'"><span class="collectiva-theme-preview is-system" aria-hidden="true"></span>Ikuti sistem</button>
            </div>
        </x-filament::section>
        <x-filament::section heading="Privasi dan ketentuan" description="Baca dokumen yang berlaku untuk akunmu.">
            <div class="collectiva-section-content">
                <div class="collectiva-actions">
                    <x-filament::button tag="a" color="gray" :href="\App\Filament\Participant\Pages\LegalDocuments::getUrl().'#privacy'">Kebijakan Privasi</x-filament::button>
                    <x-filament::button tag="a" color="gray" :href="\App\Filament\Participant\Pages\LegalDocuments::getUrl().'#terms'">Ketentuan Layanan</x-filament::button>
                    <x-filament::button tag="a" color="gray" :href="\App\Filament\Participant\Pages\HelpCenter::getUrl()">Bantuan hak data</x-filament::button>
                </div>
                <p class="collectiva-footnote">Informasi retensi dan permintaan hak data tersedia dalam Kebijakan Privasi dan Pusat Bantuan.</p>
            </div>
        </x-filament::section>
    </div>
</x-filament-panels::page>
