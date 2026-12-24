<x-filament-panels::page>
    <x-filament::section heading="Registrasi akun">
        <p>Registrasi akun saat ini {{ \App\Models\AccountRegistrationSetting::isOpen() ? 'dibuka' : 'ditutup' }}.</p>
    </x-filament::section>
    <x-filament::section heading="Publikasi kontak peserta">
        <p>Kontak peserta saat ini {{ \App\Models\AccountRegistrationSetting::contactsPublished() ? 'ditampilkan' : 'tidak ditampilkan' }}.</p>
    </x-filament::section>
</x-filament-panels::page>
