<x-filament-panels::page>
    <p class="collectiva-intro">Panduan dan persyaratan resmi untuk kompetisi yang telah dipublikasikan.</p>
    @if ($competitions->isNotEmpty())
        <nav class="collectiva-guide-nav" aria-label="Pilih panduan kompetisi">
            @foreach ($competitions as $competition)
                <a href="#kompetisi-{{ $competition->id }}">{{ $competition->name }}@if ($registration?->competition_id === $competition->id) <span>· Pilihanmu</span>@endif</a>
            @endforeach
        </nav>
    @endif
    <div class="collectiva-guide-list">
        @forelse ($competitions as $competition)
            <x-filament::section :heading="$competition->name" :id="'kompetisi-'.$competition->id">
                <div class="collectiva-guide-content">
                    @if ($registration?->competition_id === $competition->id)<x-filament::badge color="success">Kompetisi pilihanmu</x-filament::badge>@endif
                    <p class="whitespace-pre-line">{{ $competition->description ?: ($competition->short_description ?: 'Informasi kompetisi akan diumumkan.') }}</p>
                    <p><strong>Ukuran tim:</strong> {{ $competition->slug === 'plai-clash' ? '5 pemain inti + 1 cadangan opsional' : (($competition->minimum_members && $competition->maximum_members) ? $competition->minimum_members.'–'.$competition->maximum_members.' peserta' : ($competition->maximum_members ? 'Maksimal '.$competition->maximum_members.' peserta' : 'Lihat ketentuan kompetisi')) }}</p>
                    <details><summary>Persyaratan peserta dan dokumen</summary><ul>@forelse ($competition->requirements->sortBy('sort_order') as $requirement)<li>{{ $requirement->name }}{{ $requirement->is_required ? ' (wajib)' : ' (opsional)' }}@if ($requirement->description) — {{ $requirement->description }}@endif</li>@empty<li>Persyaratan belum dipublikasikan.</li>@endforelse</ul></details>
                    @foreach ($guides[$competition->id]['sections'] as $section)
                        <details><summary>{{ $section['title'] }}</summary><ul>@foreach ($section['items'] as $item)<li>{{ $item }}</li>@endforeach</ul></details>
                    @endforeach
                    <div class="collectiva-actions"><a href="{{ \App\Filament\Participant\Pages\CompetitionDetail::getUrl(['competition' => $competition->slug]) }}">Detail kompetisi →</a>@if ($guides[$competition->id]['guidebook'])<a href="{{ $guides[$competition->id]['guidebook'] }}" target="_blank" rel="noopener">Buka guidebook resmi ↗</a>@endif</div>
                </div>
            </x-filament::section>
        @empty
            <x-filament::section heading="Panduan belum tersedia">Belum ada kompetisi yang dipublikasikan untuk edisi aktif.</x-filament::section>
        @endforelse
    </div>
</x-filament-panels::page>
