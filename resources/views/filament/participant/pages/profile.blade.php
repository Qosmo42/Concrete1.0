<x-filament-panels::page>
    @vite('resources/js/filament/document-upload.ts')

    <div class="collectiva-profile-layout" x-on:registration-documents-changed.window="$wire.forceRender()">
        <aside class="collectiva-profile-card">
            @include('filament.participant.pages.profile-avatar')
            <strong>{{ $this->user()->name }}</strong>
            <span>Peserta</span>
            <p>Informasi akun digunakan untuk masuk dan menerima kabar pendaftaran.</p>
        </aside>
        <div class="collectiva-profile-details">{{ $this->profile }}<div class="collectiva-profile-actions">{{ $this->editProfileAction }}</div></div>
    </div>
    <p class="collectiva-footnote">Cukup ketua tim yang menggunakan akun; data anggota diisi saat pendaftaran.</p>
</x-filament-panels::page>
