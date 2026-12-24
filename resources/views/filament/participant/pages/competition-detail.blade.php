<x-filament-panels::page>
    @php
        $art = match ($competition->slug) { 'plai-flaghunt' => 'ctf-hero.png', 'plaithon' => 'hackathon-hero.png', 'plai-clash' => 'mlbb-hero.png', 'plai-sonic' => 'band-hero.png', default => null };
    @endphp
    <a class="collectiva-information-link" href="{{ \App\Filament\Participant\Pages\ChooseCompetition::getUrl() }}">← Kembali ke pilihan kompetisi</a>
    <x-filament::section :heading="$competition->name">
        <div class="collectiva-detail-intro">
            <div><x-filament::badge :color="$availability['available'] ? 'success' : 'gray'">{{ $availability['status'] }}</x-filament::badge>
                <p>{{ $competition->description ?: ($competition->short_description ?: 'Informasi kompetisi akan diumumkan oleh panitia.') }}</p>
                <p>Biaya: {{ $competition->registration_fee_idr === 0 ? 'Gratis' : ($competition->registration_fee_idr === null ? 'Belum diumumkan' : 'Rp'.number_format($competition->registration_fee_idr, 0, ',', '.')) }}</p>
                @if ($competition->maximum_members)<p>Jumlah peserta: @if ($competition->minimum_members) {{ $competition->minimum_members }}–{{ $competition->maximum_members }} @else maks. {{ $competition->maximum_members }} @endif</p>@endif
                @if ($competition->registration_opens_at && $competition->registration_closes_at)<p>Pendaftaran: {{ $competition->registration_opens_at->timezone('Asia/Jakarta')->translatedFormat('d M Y H:i') }} – {{ $competition->registration_closes_at->timezone('Asia/Jakarta')->translatedFormat('d M Y H:i') }} WIB</p>@endif
            </div>
            @if ($art)<img src="{{ asset('images/collectiva/competitions/'.$art) }}" alt="" />@endif
        </div>
    </x-filament::section>
    <x-filament::section heading="Persyaratan">
        <ul class="collectiva-detail-list">@forelse ($competition->requirements as $requirement)<li><strong>{{ $requirement->name }}</strong> · {{ $requirement->is_required ? 'Wajib' : 'Opsional' }} @if ($requirement->description)<p>{{ $requirement->description }}</p>@endif</li>@empty<li>Persyaratan belum diumumkan.</li>@endforelse</ul>
    </x-filament::section>
    @foreach ($sections as $section)
        <x-filament::section :heading="$section['title']"><ul class="collectiva-detail-list">@foreach ($section['items'] as $item)<li>{{ $item }}</li>@endforeach</ul></x-filament::section>
    @endforeach
    <x-filament::section heading="Jadwal kompetisi">
        <ul class="collectiva-detail-list">@forelse ($competition->timelines as $item)<li><strong>{{ $item->title }}</strong> · {{ $item->starts_at?->timezone('Asia/Jakarta')->translatedFormat('d M Y') ?? 'Tanggal menyusul' }}</li>@empty<li>Jadwal belum diumumkan.</li>@endforelse</ul>
    </x-filament::section>
    @if ($registration && $registration->competition_id === $competition->id)
        <x-filament::button tag="a" :href="\App\Filament\Participant\Resources\RegistrationResource::getUrl('view', ['record' => $registration])">Lihat Pendaftaran</x-filament::button>
    @elseif (! $registration && $availability['available'])
        <x-filament::button tag="a" :href="\App\Filament\Participant\Pages\ChooseCompetition::getUrl(['competition' => $competition->id])">Mulai Pendaftaran</x-filament::button>
    @endif
</x-filament-panels::page>
