<x-filament-widgets::widget>
    <x-filament::section>
        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 1rem; border-left: 5px solid #FBB83B; padding-left: 1rem;">
            <div>
                <p style="color: #5B4B9A; font-weight: 700;">PLAI COLLECTIVA</p>
                <h2 style="color: #37265F; font-family: 'Archivo Black', 'Plus Jakarta Sans', sans-serif; font-size: clamp(1.25rem, 3vw, 2rem);">
                    Selamat datang, {{ auth()->user()?->name }}!
                </h2>
                <p style="color: #22353B; margin-top: 0.5rem;">Pantau pendaftaranmu dan lanjutkan langkah berikutnya di sini.</p>
            </div>
            <img src="{{ asset('images/collectiva/mascot/welcome.png') }}" alt="Maskot COLLECTIVA menyambut peserta" width="112" height="112" style="max-width: 112px; height: auto;" />
        </div>
    </x-filament::section>
</x-filament-widgets::widget>
