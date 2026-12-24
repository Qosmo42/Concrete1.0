<x-filament-widgets::widget>
    <x-filament::section heading="Pemeriksaan kesiapan edisi" description="Status berdasarkan konfigurasi runtime; persetujuan institusi tetap memerlukan bukti operator.">
        @if ($event)
            <p class="collectiva-admin-readiness-edition">{{ $event->name }}</p>
            <div class="collectiva-admin-checks">
                @foreach ($checks as $check)
                    <div class="collectiva-admin-check">
                        <div><strong>{{ $check['label'] }}</strong><p>{{ $check['detail'] }}</p></div>
                        <x-filament::badge :color="$check['ready'] ? 'success' : 'warning'">{{ $check['ready'] ? 'Siap menurut konfigurasi' : 'Perlu tindak lanjut' }}</x-filament::badge>
                    </div>
                @endforeach
            </div>
        @else
            <p>Belum ada edisi acara yang dapat diperiksa.</p>
        @endif
    </x-filament::section>
</x-filament-widgets::widget>
