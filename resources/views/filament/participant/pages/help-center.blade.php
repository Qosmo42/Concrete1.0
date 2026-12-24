<x-filament-panels::page>
    <p class="collectiva-intro">Temukan bantuan untuk akun, pendaftaran, dokumen, dan privasi.</p>
    <div class="collectiva-help-list">
        <x-filament::section heading="Akun peserta">
            <details><summary>Bagaimana cara mengelola akun?</summary><p>Gunakan Profil Saya untuk mengubah nama atau email. Jika email berubah, kamu perlu memverifikasinya kembali. Pengaturan kata sandi dan autentikasi dua faktor tersedia di Keamanan Akun.</p></details>
        </x-filament::section>
        <x-filament::section heading="Pendaftaran tim">
            <details><summary>Bagaimana memulai pendaftaran?</summary><p>Pilih kompetisi dan konfirmasi persetujuan melalui sekolah sebelum mengisi data peserta. Satu akun ketua tim mengelola satu tim pada satu kompetisi per edisi.</p></details>
            <details><summary>Bagaimana melanjutkan pendaftaran?</summary><p>Buka Pendaftaran Saya untuk melihat status dan melanjutkan draf apabila perubahan masih tersedia.</p></details>
        </x-filament::section>
        <x-filament::section heading="Dokumen dan revisi">
            <details><summary>Bagaimana mengunggah dokumen?</summary><p>Buka dokumen pada halaman pendaftaran. Pilih peserta yang sesuai untuk setiap pas foto dan kartu pelajar. Status pemeriksaan keamanan dan peninjauan panitia ditampilkan terpisah.</p></details>
            <details><summary>Apa yang dilakukan jika panitia meminta revisi?</summary><p>Buka detail pendaftaran dan ikuti arahan panitia sebelum batas revisi yang ditampilkan.</p></details>
        </x-filament::section>
        <x-filament::section heading="Pengunduran diri dan privasi">
            <details><summary>Bagaimana mengajukan pengunduran diri?</summary><p>Hubungi panitia melalui jalur resmi. Panitia memproses pengunduran diri dari panel admin.</p></details>
            <details><summary>Bagaimana meminta akses, koreksi, atau penghapusan data?</summary><p>Permintaan mengikuti Kebijakan Privasi dan SOP yang berlaku. Hubungi panitia melalui kontak resmi setelah diumumkan.</p><a href="{{ \App\Filament\Participant\Pages\LegalDocuments::getUrl().'#privacy' }}">Baca Kebijakan Privasi</a></details>
        </x-filament::section>
        <x-filament::section heading="Kontak resmi">
            @forelse ($contactPersons as $contact)<p>{{ is_array($contact) ? ($contact['name'] ?? $contact['label'] ?? 'Panitia') : $contact }}</p>@empty<p>Kontak resmi belum diumumkan.</p>@endforelse
        </x-filament::section>
    </div>
</x-filament-panels::page>
