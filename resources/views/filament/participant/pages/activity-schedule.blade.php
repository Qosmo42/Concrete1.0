<x-filament-panels::page>
    <p class="collectiva-intro">Jadwal resmi edisi ini dan kompetisi pilihanmu. Waktu ditampilkan dalam WIB.</p>
    @if ($nextAgenda)
        <x-filament::section heading="Agenda berikutnya">
            <strong>{{ $nextAgenda->title }}</strong>
            <p>{{ $nextAgenda->starts_at->timezone('Asia/Jakarta')->translatedFormat('d F Y') }} · {{ $nextAgenda->competition?->name ?? 'Agenda umum' }}</p>
        </x-filament::section>
    @endif
    <div class="collectiva-actions" role="group" aria-label="Filter jadwal">
        @foreach (['semua' => 'Semua agenda', 'umum' => 'Agenda umum', 'kompetisi' => 'Kompetisi saya'] as $value => $label)
            <button type="button" wire:click="$set('agendaFilter', '{{ $value }}')" aria-pressed="{{ $this->agendaFilter === $value ? 'true' : 'false' }}" class="collectiva-filter-button">{{ $label }}</button>
        @endforeach
    </div>
    @php
        $filteredTimelines = $timelines->filter(fn ($item) => match ($this->agendaFilter) {
            'umum' => $item->competition_id === null,
            'kompetisi' => $registration !== null && $item->competition_id === $registration->competition_id,
            default => true,
        });
        $groups = $filteredTimelines->groupBy(fn ($item) => $item->starts_at?->timezone('Asia/Jakarta')->translatedFormat('d F Y') ?? 'Tanggal menyusul');
    @endphp
    @forelse ($groups as $date => $items)
        <section class="collectiva-agenda-group" aria-label="{{ $date }}">
            <h2>{{ $date }}</h2>
            @foreach ($items as $item)
                <article class="collectiva-agenda-item">
                    <div><strong>{{ $item->title }}</strong><p>{{ $item->competition?->name ?? 'Agenda umum' }} · {{ $item->starts_at ? ($item->starts_at->timezone('Asia/Jakarta')->isPast() ? 'Sudah dimulai' : 'Mendatang') : 'Tanggal menyusul' }}</p></div>
                    @if ($item->description)<p>{{ $item->description }}</p>@endif
                    @if ($item->location)<p>Lokasi: {{ $item->location }}</p>@endif
                </article>
            @endforeach
        </section>
    @empty
        <x-filament::section heading="Belum ada jadwal">Tidak ada agenda untuk pilihan ini.</x-filament::section>
    @endforelse
</x-filament-panels::page>
