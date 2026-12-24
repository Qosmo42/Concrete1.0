<x-filament-panels::page>
    <x-filament::button tag="a" :href="\App\Filament\Participant\Pages\ParticipantAnnouncements::getUrl()" color="gray">Kembali ke pengumuman</x-filament::button>
    <x-filament::section>
        <div class="flex flex-wrap gap-2"><x-filament::badge color="info">{{ $announcement->category->definition()['label'] }}</x-filament::badge>@if ($announcement->competition)<x-filament::badge color="gray">{{ $announcement->competition->name }}</x-filament::badge>@endif</div>
        <h2 class="mt-3 text-xl font-semibold">{{ $announcement->title }}</h2>
        <p>{{ $announcement->published_at?->timezone('Asia/Jakarta')->translatedFormat('d F Y') }} WIB</p>
        <div class="mt-4 whitespace-pre-line break-words">{{ $announcement->content }}</div>
    </x-filament::section>
</x-filament-panels::page>
